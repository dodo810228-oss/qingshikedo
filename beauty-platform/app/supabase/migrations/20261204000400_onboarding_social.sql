-- =========================================================
-- 0400 業者申請與審核、邀請加入店家、評價、作品、收藏追蹤、附近搜尋
-- =========================================================

-- ---------- 業者申請（獨立設計師 / 店家） ----------
create or replace function public.become_provider(
  p_kind text,                     -- 'solo' 獨立設計師 / 'salon' 店家
  p_public_name text,              -- 設計師對外名稱（店家老闆不接客時可 null）
  p_org_name text,
  p_city text, p_district text, p_address text, p_area_label text,
  p_lat double precision, p_lng double precision,
  p_is_private_residence boolean default false,
  p_owner_is_bookable boolean default true)
returns public.organizations
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := require_user(); v_pp uuid; o organizations; v_loc uuid; v_mem uuid; v_geo geography; v_pub geography;
begin
  if p_kind not in ('solo','salon') then perform raise_app_error('INVALID_INPUT', 'kind'); end if;
  if p_kind = 'solo' then p_owner_is_bookable := true; end if;
  if p_kind = 'solo' and exists (select 1 from memberships m join organizations g on g.id = m.org_id
                                 where m.user_id = v_uid and g.kind = 'solo' and m.status = 'active') then
    perform raise_app_error('INVALID_INPUT', 'already_has_solo_studio');
  end if;
  if p_owner_is_bookable then
    if coalesce(trim(p_public_name), '') = '' then perform raise_app_error('INVALID_INPUT', 'public_name'); end if;
    insert into provider_profiles(user_id, public_name) values (v_uid, trim(p_public_name))
    on conflict (user_id) do update set public_name = provider_profiles.public_name
    returning id into v_pp;
  end if;

  v_geo := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;
  -- 私人工作室：公開座標隨機偏移約 300–500 公尺，避免地圖暴露住處
  v_pub := case when p_is_private_residence
                then st_project(v_geo, 300 + random() * 200, radians(random() * 360))::geography
                else v_geo end;

  insert into organizations(kind, name, created_by, verification_status)
  values (p_kind, trim(p_org_name), v_uid, 'pending') returning * into o;
  insert into locations(org_id, name, city, district, address_line1, public_area_label, geo, geo_public, is_private_residence,
                        verification_status)
  values (o.id, trim(p_org_name), p_city, p_district, p_address, p_area_label, v_geo, v_pub, p_is_private_residence, 'pending')
  returning id into v_loc;
  insert into memberships(org_id, user_id, provider_profile_id, role, employment_type, bookable)
  values (o.id, v_uid, v_pp, 'owner', 'owner', p_owner_is_bookable) returning id into v_mem;
  insert into membership_locations values (v_mem, v_loc);
  -- 預設營業時間：每天 11:00–20:00（上架流程中可修改）
  insert into location_hours(location_id, weekday, opens, closes)
  select v_loc, d, '11:00', '20:00' from generate_series(0, 6) d;
  update users set last_active_mode = 'provider', last_active_org_id = o.id where id = v_uid;
  insert into audit_logs(actor_user_id, org_id, action, target_type, target_id) values (v_uid, o.id, 'org.create', 'organization', o.id);
  return o;
end $$;

-- 送出審核（上架精靈最後一步）
create or replace function public.submit_for_review(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user();
begin
  if not has_org_permission(p_org, 'org.settings.manage') then perform raise_app_error('FORBIDDEN'); end if;
  if not exists (select 1 from services where org_id = p_org and is_active) then perform raise_app_error('INVALID_INPUT', 'need_service'); end if;
  update organizations set verification_status = 'pending' where id = p_org and verification_status in ('draft','rejected','pending');
end $$;

-- 平台審核（內部後台使用）
create or replace function public.admin_review_org(p_org uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user(); v_status text := case when p_approve then 'verified' else 'rejected' end;
begin
  if not is_platform_admin() then perform raise_app_error('FORBIDDEN'); end if;
  update organizations set verification_status = v_status where id = p_org;
  update locations set verification_status = v_status where org_id = p_org;
  insert into audit_logs(actor_user_id, org_id, action, target_type, target_id, diff)
  values (v_uid, p_org, 'org.review', 'organization', p_org, jsonb_build_object('approve', p_approve, 'note', p_note));
  perform _notify(created_by, case when p_approve then 'provider_approved' else 'provider_rejected' end, null,
                  jsonb_build_object('org_id', p_org, 'note', p_note))
  from organizations where id = p_org;
end $$;

-- ---------- 店家邀請設計師 ----------
create or replace function public.create_org_invite(p_org uuid, p_role text default 'stylist', p_location uuid default null)
returns public.org_invites
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user(); i org_invites;
begin
  if not has_org_permission(p_org, 'org.members.manage') then perform raise_app_error('FORBIDDEN'); end if;
  if p_location is not null and not exists (select 1 from locations where id = p_location and org_id = p_org) then
    perform raise_app_error('NOT_FOUND', 'location');
  end if;
  insert into org_invites(org_id, role, location_id, created_by) values (p_org, p_role, p_location, v_uid) returning * into i;
  return i;
end $$;

create or replace function public.accept_org_invite(p_code text, p_public_name text) returns public.memberships
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user(); i org_invites; v_pp uuid; m memberships; v_loc uuid;
begin
  select * into i from org_invites where code = upper(trim(p_code)) and accepted_at is null and revoked_at is null and expires_at > now()
  for update;
  if i.id is null then perform raise_app_error('NOT_FOUND', 'invite'); end if;
  insert into provider_profiles(user_id, public_name) values (v_uid, trim(p_public_name))
  on conflict (user_id) do update set public_name = provider_profiles.public_name
  returning id into v_pp;
  insert into memberships(org_id, user_id, provider_profile_id, role,
                          employment_type, bookable, invited_by)
  values (i.org_id, v_uid, v_pp, i.role,
          case i.role when 'chair_renter' then 'chair_rental' else 'employee' end,
          i.role in ('stylist','chair_renter','manager'), i.created_by)
  returning * into m;
  v_loc := coalesce(i.location_id, (select id from locations where org_id = i.org_id order by created_at limit 1));
  insert into membership_locations values (m.id, v_loc);
  update org_invites set accepted_by = v_uid, accepted_at = now() where id = i.id;
  return m;
end $$;

-- 設計師離職 / 被移除：成員關係結束，個人帳號、作品、評價保留在個人檔案
create or replace function public.end_membership(p_membership uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user(); m memberships;
begin
  select * into m from memberships where id = p_membership;
  if m.id is null then perform raise_app_error('NOT_FOUND'); end if;
  if not (m.user_id = v_uid or has_org_permission(m.org_id, 'org.members.manage')) then perform raise_app_error('FORBIDDEN'); end if;
  update memberships set status = 'ended', end_date = current_date, bookable = false, ended_reason = p_reason where id = p_membership;
  delete from shifts where membership_id = p_membership and lower(period) > now();
  update availability_offers set status = 'withdrawn' where membership_id = p_membership and status = 'open';
  -- 店家頁上的作品：依授權 while_employed，30 天後自動下架（由排程處理 org_display_until）
  update portfolio_items set org_display_until = now() + interval '30 days'
   where author_provider_profile_id = m.provider_profile_id and org_id = m.org_id and org_display_license = 'while_employed';
end $$;

-- ---------- 作品 ----------
create table public.portfolio_items (
  id uuid primary key default gen_random_uuid(),
  author_provider_profile_id uuid not null references public.provider_profiles(id) on delete cascade,
  org_id uuid references public.organizations(id) on delete set null,
  service_id uuid references public.services(id) on delete set null,
  category_code text references public.service_categories(code),
  created_by_user_id uuid not null references public.users(id),
  media jsonb not null,                 -- [{"path":"...","w":1080,"h":1350}]
  tags text[] not null default '{}',
  caption text,
  booking_id uuid references public.bookings(id),
  authorship_declared boolean not null check (authorship_declared),   -- 上傳時必須聲明為本人／本店作品
  client_consent text not null default 'face_hidden' check (client_consent in ('none','face_hidden','full')),
  org_display_license text not null default 'while_employed' check (org_display_license in ('while_employed','perpetual_non_exclusive','none')),
  org_display_until timestamptz,
  visibility text not null default 'public' check (visibility in ('public','org_only','private')),
  status text not null default 'active' check (status in ('active','hidden','removed')),
  created_at timestamptz not null default now()
);
create index portfolio_author_idx on public.portfolio_items(author_provider_profile_id, created_at desc);
create index portfolio_feed_idx on public.portfolio_items(created_at desc) where status = 'active' and visibility = 'public';

-- ---------- 評價（只有完成的預約、14 天內、每筆一次） ----------
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id),
  consumer_user_id uuid not null references public.users(id),
  org_id uuid not null references public.organizations(id),
  location_id uuid not null references public.locations(id),
  provider_profile_id uuid not null references public.provider_profiles(id),
  rating smallint not null check (rating between 1 and 5),
  tags text[] not null default '{}',
  body text check (length(body) <= 1000),
  photo_paths text[] not null default '{}',
  photo_consent boolean not null default false,
  status text not null default 'published' check (status in ('published','pending_moderation','hidden','disputed')),
  provider_reply text,
  replied_by uuid references public.users(id),
  replied_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.create_review(p_booking uuid, p_rating int, p_tags text[] default '{}', p_body text default null,
  p_photo_paths text[] default '{}', p_photo_consent boolean default false)
returns public.reviews
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user(); b bookings; r reviews;
begin
  select * into b from bookings where id = p_booking;
  if b.id is null or b.consumer_user_id is distinct from v_uid then perform raise_app_error('FORBIDDEN'); end if;
  if b.status <> 'completed' or b.completed_at < now() - interval '14 days' then perform raise_app_error('INVALID_INPUT', 'not_reviewable'); end if;
  if p_rating not between 1 and 5 then perform raise_app_error('INVALID_INPUT', 'rating'); end if;
  insert into reviews(booking_id, consumer_user_id, org_id, location_id, provider_profile_id, rating, tags, body, photo_paths, photo_consent)
  values (b.id, v_uid, b.org_id, b.location_id, b.provider_profile_id, p_rating, coalesce(p_tags,'{}'), nullif(trim(p_body),''),
          case when p_photo_consent then coalesce(p_photo_paths,'{}') else '{}' end, p_photo_consent)
  returning * into r;
  update provider_profiles pp set
    rating_count = x.c, rating_avg = x.a
  from (select count(*) c, round(avg(rating)::numeric, 2) a from reviews where provider_profile_id = b.provider_profile_id and status = 'published') x
  where pp.id = b.provider_profile_id;
  perform _notify(_provider_user(b.id), 'provider_new_review', b.id);
  return r;
exception when unique_violation then
  perform raise_app_error('INVALID_INPUT', 'already_reviewed');
end $$;

create or replace function public.reply_review(p_review uuid, p_reply text) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user(); r reviews;
begin
  select * into r from reviews where id = p_review;
  if r.id is null then perform raise_app_error('NOT_FOUND'); end if;
  if not (has_org_permission(r.org_id, 'review.reply')
          and (has_org_permission(r.org_id, 'booking.view_all')
               or exists (select 1 from provider_profiles where id = r.provider_profile_id and user_id = v_uid))) then
    perform raise_app_error('FORBIDDEN');
  end if;
  update reviews set provider_reply = nullif(trim(p_reply), ''), replied_by = v_uid, replied_at = now() where id = p_review;
end $$;

-- ---------- 收藏與追蹤 ----------
create table public.favorites (
  user_id uuid not null references public.users(id) on delete cascade,
  portfolio_item_id uuid not null references public.portfolio_items(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, portfolio_item_id)
);
create table public.provider_followers (
  provider_profile_id uuid not null references public.provider_profiles(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (provider_profile_id, user_id)
);

-- ---------- 推播裝置 ----------
create table public.device_tokens (
  token text primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  platform text not null check (platform in ('ios','android','web')),
  last_seen_at timestamptz not null default now()
);

-- ---------- 公開檢視（只暴露安全欄位；私宅不露門牌與精確座標） ----------
create view public.public_locations as
select l.id, l.org_id, o.name as org_name, o.kind as org_kind, l.name, l.city, l.district,
       case when l.is_private_residence then null else l.address_line1 end as address_line1,
       l.public_area_label, l.is_private_residence,
       st_y(l.geo_public::geometry) as lat, st_x(l.geo_public::geometry) as lng,
       l.parking_note, l.photos
from public.locations l join public.organizations o on o.id = l.org_id
where l.status = 'active' and o.status = 'active' and o.verification_status = 'verified';

create view public.public_providers as
select m.id as membership_id, m.org_id, ml.location_id, pp.id as provider_profile_id, pp.public_name, pp.slug, pp.bio,
       pp.specialties, pp.years_experience, pp.avatar_path, pp.instagram_handle,
       pp.identity_verification_status = 'verified' as identity_verified,
       pp.rating_avg, pp.rating_count, pp.completed_count, pp.reliability_score
from public.memberships m
join public.provider_profiles pp on pp.id = m.provider_profile_id and pp.status = 'active'
join public.membership_locations ml on ml.membership_id = m.id
join public.organizations o on o.id = m.org_id and o.status = 'active' and o.verification_status = 'verified'
where m.status = 'active' and m.bookable;

-- 已成立預約的完整地址（私宅只在預約成立後揭露給該消費者）
create or replace function public.get_booking_address(p_booking uuid)
returns table(address_line1 text, address_line2 text, lat double precision, lng double precision)
language sql stable security definer set search_path = public as $$
  select l.address_line1, l.address_line2, st_y(l.geo::geometry), st_x(l.geo::geometry)
  from bookings b join locations l on l.id = b.location_id
  where b.id = p_booking
    and ((b.consumer_user_id = auth.uid() and b.status in ('confirmed','checked_in','completed'))
         or public.is_org_member(b.org_id))
$$;

-- ---------- 附近搜尋：依距離與「最早可約時間」 ----------
create or replace function public.search_nearby(
  p_lat double precision, p_lng double precision, p_radius_m int default 5000,
  p_category text default null, p_from timestamptz default now(), p_to timestamptz default null, p_limit int default 30)
returns table(membership_id uuid, location_id uuid, provider_profile_id uuid, public_name text, org_name text,
              district text, public_area_label text, distance_m double precision,
              service_id uuid, service_name text, price bigint, price_type text,
              next_slot timestamptz, next_mode text, rating_avg numeric, rating_count int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_here geography := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;
  v_to timestamptz := coalesce(p_to, date_trunc('day', p_from at time zone 'Asia/Taipei') at time zone 'Asia/Taipei' + interval '1 day');
  r record; s record; v_n int := 0;
begin
  for r in
    select pv.membership_id, pv.location_id, pv.provider_profile_id, pv.public_name, pl.org_name, pl.district,
           pl.public_area_label, st_distance(l.geo_public, v_here) d, pv.rating_avg, pv.rating_count
    from public_providers pv
    join public_locations pl on pl.id = pv.location_id
    join locations l on l.id = pv.location_id
    where st_dwithin(l.geo_public, v_here, p_radius_m)
    order by d
    limit 200
  loop
    select sv.id, sv.name, coalesce(ss.price_override, sv.price_min) price, sv.price_type into s
    from staff_services ss join services sv on sv.id = ss.service_id and sv.is_active
    join service_categories c on c.code = sv.category_code
    where ss.membership_id = r.membership_id and ss.is_enabled
      and (p_category is null or c.code = p_category or c.parent_code = p_category)
    order by coalesce(ss.price_override, sv.price_min) limit 1;
    continue when s.id is null;

    membership_id := r.membership_id; location_id := r.location_id; provider_profile_id := r.provider_profile_id;
    public_name := r.public_name; org_name := r.org_name; district := r.district; public_area_label := r.public_area_label;
    distance_m := r.d; service_id := s.id; service_name := s.name; price := s.price; price_type := s.price_type;
    rating_avg := r.rating_avg; rating_count := r.rating_count;
    select g.slot_start, g.mode into next_slot, next_mode
      from get_available_slots(r.membership_id, r.location_id, s.id, p_from, v_to) g limit 1;
    if next_slot is not null then
      return next; v_n := v_n + 1;
      exit when v_n >= p_limit;
    end if;
  end loop;
end $$;
