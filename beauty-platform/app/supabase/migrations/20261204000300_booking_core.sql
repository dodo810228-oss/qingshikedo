-- =========================================================
-- 0300 預約核心：預約、占位（防重複預約）、狀態機、空檔計算、成交費
-- 所有寫入都經過 security definer RPC，並在函式內重新驗證權限。
-- =========================================================

-- ---------- 店家顧客名冊 ----------
create table public.org_customers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  name text,
  phone_e164 text,
  tags text[] not null default '{}',
  notes text,
  created_via text not null check (created_via in ('marketplace','merchant_link','walk_in','import')),
  first_visit_at timestamptz,
  last_visit_at timestamptz,
  visit_count int not null default 0,
  created_at timestamptz not null default now()
);
create unique index org_customers_user_uq on public.org_customers(org_id, user_id) where user_id is not null;

-- ---------- 預約 ----------
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  client_request_id uuid not null unique,           -- 冪等鍵（App 產生，重試沿用）
  consumer_user_id uuid references public.users(id),
  org_customer_id uuid references public.org_customers(id),
  org_id uuid not null references public.organizations(id),
  location_id uuid not null references public.locations(id),
  provider_membership_id uuid not null references public.memberships(id),
  provider_profile_id uuid not null references public.provider_profiles(id),  -- 快照：評價與作品歸屬
  service_id uuid not null references public.services(id),
  service_name_snapshot text not null,
  mode text not null check (mode in ('instant','request')),
  status text not null check (status in ('held','requested','awaiting_payment','confirmed','checked_in',
                                         'completed','cancelled_by_consumer','cancelled_by_provider',
                                         'declined','expired','no_show')),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  blocked_period tstzrange not null,
  currency char(3) not null default 'TWD',
  price bigint not null,
  price_type text not null,
  deposit_amount bigint not null default 0,
  cancellation_policy_snapshot jsonb,
  attribution text not null check (attribution in ('marketplace','merchant_link','merchant_entry')),
  source text not null default 'app' check (source in ('app','walk_in','phone','line','rebook')),
  is_new_client boolean,
  platform_fee_bps int,
  platform_fee_amount bigint,
  platform_fee_waived boolean,
  hold_expires_at timestamptz,
  request_expires_at timestamptz,
  confirmed_at timestamptz, checked_in_at timestamptz, completed_at timestamptz, cancelled_at timestamptz,
  cancel_reason text,
  refund_pct int,
  consumer_note text,
  reference_images text[] not null default '{}',
  walk_in_name text,
  created_by uuid references public.users(id),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index bookings_consumer_idx on public.bookings(consumer_user_id, starts_at desc);
create index bookings_provider_idx on public.bookings(provider_profile_id, starts_at);
create index bookings_org_idx on public.bookings(org_id, starts_at);
create index bookings_expiry_idx on public.bookings(status) where status in ('held','requested','awaiting_payment');
create trigger bookings_touch before update on public.bookings for each row execute function touch_updated_at();

-- 占位表：防重複預約的最後防線（資料庫層保證）
create table public.booking_allocations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  provider_profile_id uuid references public.provider_profiles(id),
  resource_id uuid,
  period tstzrange not null check (not isempty(period) and lower_inc(period) and not upper_inc(period)),
  is_blocking boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(provider_profile_id, resource_id) = 1),
  -- 同一個「人」不可同時有兩個占位（跨店、跨組織皆適用）
  constraint no_double_booking_person exclude using gist
    (provider_profile_id with =, period with &&) where (is_blocking and provider_profile_id is not null),
  constraint no_double_booking_resource exclude using gist
    (resource_id with =, period with &&) where (is_blocking and resource_id is not null)
);
create index booking_allocations_booking_idx on public.booking_allocations(booking_id);

create table public.booking_events (
  id bigserial primary key,
  booking_id uuid not null references public.bookings(id) on delete cascade,
  from_status text,
  to_status text not null,
  actor_user_id uuid,
  actor_kind text not null check (actor_kind in ('consumer','provider','system','admin')),
  reason text,
  created_at timestamptz not null default now()
);

create table public.notification_outbox (
  id bigserial primary key,
  user_id uuid references public.users(id) on delete cascade,
  channel text not null default 'push' check (channel in ('push','line','sms','email')),
  template text not null,
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text unique,
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create or replace function public.blocking_statuses() returns text[]
language sql immutable as $$ select array['held','requested','awaiting_payment','confirmed','checked_in'] $$;

-- ---------- 錯誤代碼（App 依代碼顯示訊息） ----------
-- AUTH_REQUIRED, ACCOUNT_SUSPENDED, NOT_FOUND, FORBIDDEN, INVALID_INPUT, SLOT_UNAVAILABLE, SLOT_TAKEN,
-- TOO_MANY_HOLDS, INVALID_TRANSITION, VERSION_CONFLICT, REQUEST_EXPIRED, SELF_BOOKING
create or replace function public.raise_app_error(p_code text, p_detail text default null) returns void
language plpgsql as $$
begin
  raise exception '%', p_code using errcode = 'P0001', detail = coalesce(p_detail, '');
end $$;

create or replace function public.require_user() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_status text;
begin
  if v_uid is null then perform raise_app_error('AUTH_REQUIRED'); end if;
  select status into v_status from users where id = v_uid;
  if v_status is null then perform raise_app_error('AUTH_REQUIRED'); end if;
  if v_status <> 'active' then perform raise_app_error('ACCOUNT_SUSPENDED'); end if;
  return v_uid;
end $$;

-- ---------- 服務的實際時長與價格（含個人覆寫） ----------
create or replace function public.staff_service_terms(p_membership uuid, p_service uuid,
  out duration_min int, out price bigint, out buffer_before int, out buffer_after int)
language sql stable security definer set search_path = public as $$
  select coalesce(ss.duration_override_min, s.duration_min),
         coalesce(ss.price_override, s.price_min),
         s.buffer_before_min, s.buffer_after_min
  from services s
  join staff_services ss on ss.service_id = s.id and ss.membership_id = p_membership and ss.is_enabled
  where s.id = p_service and s.is_active
$$;

-- ---------- 可接客時段（班表 ∪ 釋出空檔）−（封鎖時段） ----------
create or replace function public.open_windows(p_membership uuid, p_location uuid, p_service uuid,
  p_from timestamptz, p_to timestamptz)
returns tstzmultirange
language sql stable security definer set search_path = public as $$
  with m as (select provider_profile_id pp from memberships where id = p_membership),
  w as (select tstzrange(p_from, p_to, '[)') r),
  opened as (
    select coalesce(range_agg(x.p * w.r), '{}'::tstzmultirange) mr from w, (
      select sh.period p from shifts sh, m
       where sh.membership_id = p_membership and sh.location_id = p_location
         and sh.status = 'scheduled' and sh.period && tstzrange(p_from, p_to)
      union all
      select o.period from availability_offers o, m
       where o.membership_id = p_membership and o.location_id = p_location and o.status = 'open'
         and o.expires_at > now()
         and (o.service_ids is null or p_service = any(o.service_ids))
         and o.period && tstzrange(p_from, p_to)
    ) x
  ),
  blocked as (
    select coalesce(range_agg(t.period), '{}'::tstzmultirange) mr
    from time_blocks t, m where t.provider_profile_id = m.pp and t.period && tstzrange(p_from, p_to)
  )
  select opened.mr - blocked.mr from opened, blocked
$$;

-- ---------- 實際的預約模式（即時 / 需確認） ----------
create or replace function public.effective_booking_mode(p_membership uuid, p_service uuid, p_location uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_mode text; v_cat_mode text; v_loc_mode text; v_private boolean;
  v_confirmed timestamptz; v_completed int;
begin
  select s.booking_mode, c.default_booking_mode into v_mode, v_cat_mode
    from services s join service_categories c on c.code = s.category_code where s.id = p_service;
  select default_booking_mode, is_private_residence into v_loc_mode, v_private from locations where id = p_location;
  select pp.schedule_confirmed_at, pp.completed_count into v_confirmed, v_completed
    from memberships m join provider_profiles pp on pp.id = m.provider_profile_id where m.id = p_membership;

  v_mode := coalesce(v_mode, v_cat_mode);
  if v_loc_mode = 'request' then v_mode := 'request'; end if;
  -- 空檔太久沒確認 → 自動降級為需確認，避免消費者看到不準的「有空」
  if v_mode = 'instant' and (v_confirmed is null
      or v_confirmed < now() - make_interval(days => setting_int('stale_schedule_days'))) then
    v_mode := 'request';
  end if;
  -- 私人工作室前 N 筆強制需確認（雙方安全）
  if v_private and v_completed < setting_int('private_studio_forced_request_count') then
    v_mode := 'request';
  end if;
  return v_mode;
end $$;

-- ---------- 空檔查詢（消費者端顯示用；真正保證在占位約束） ----------
create or replace function public.get_available_slots(p_membership uuid, p_location uuid, p_service uuid,
  p_from timestamptz, p_to timestamptz)
returns table(slot_start timestamptz, slot_end timestamptz, mode text)
language plpgsql stable security definer set search_path = public as $$
declare
  t record; l record; v_pp uuid; v_free tstzmultirange; v_mode text; v_to timestamptz;
begin
  select * into t from staff_service_terms(p_membership, p_service);
  if t.duration_min is null then return; end if;
  select * into l from locations where id = p_location and status = 'active';
  if l.id is null then return; end if;
  if not exists (select 1 from membership_locations where membership_id = p_membership and location_id = p_location) then return; end if;
  select provider_profile_id into v_pp from memberships where id = p_membership and status = 'active' and bookable;
  if v_pp is null then return; end if;

  v_to := least(p_to, now() + make_interval(days => l.max_advance_days));
  if v_to <= p_from then return; end if;
  v_mode := effective_booking_mode(p_membership, p_service, p_location);

  v_free := open_windows(p_membership, p_location, p_service, p_from - interval '2 hours', v_to + interval '2 hours')
          - coalesce((select range_agg(a.period) from booking_allocations a
                       where a.provider_profile_id = v_pp and a.is_blocking
                         and (a.expires_at is null or a.expires_at > now())
                         and a.period && tstzrange(p_from - interval '2 hours', v_to + interval '2 hours')),
                     '{}'::tstzmultirange);

  return query
  select gs, gs + make_interval(mins => t.duration_min), v_mode
  from unnest(v_free) r,
       generate_series(
         date_bin(make_interval(mins => l.slot_granularity_min),
                  greatest(lower(r) + make_interval(mins => t.buffer_before), p_from)
                    + make_interval(mins => l.slot_granularity_min) - interval '1 microsecond',
                  timestamptz '2000-01-01 00:00+00'),
         upper(r) - make_interval(mins => t.duration_min + t.buffer_after),
         make_interval(mins => l.slot_granularity_min)) gs
  where gs >= now() + make_interval(mins => l.min_lead_time_min)
    and gs < v_to
  order by gs;
end $$;

-- ---------- 內部：寫事件與通知 ----------
create or replace function public._log_booking_event(p_booking uuid, p_from text, p_to text, p_actor_kind text, p_reason text)
returns void language sql security definer set search_path = public as $$
  insert into booking_events(booking_id, from_status, to_status, actor_user_id, actor_kind, reason)
  values (p_booking, p_from, p_to, auth.uid(), p_actor_kind, p_reason)
$$;

create or replace function public._notify(p_user uuid, p_template text, p_booking uuid, p_payload jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into notification_outbox(user_id, template, payload, dedupe_key)
  select p_user, p_template, p_payload || jsonb_build_object('booking_id', p_booking),
         'booking:' || p_booking || ':' || p_template || ':' || p_user
  where p_user is not null
  on conflict (dedupe_key) do nothing
$$;

-- 通知「該預約的業者端」（設計師本人）
create or replace function public._provider_user(p_booking uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select m.user_id from bookings b join memberships m on m.id = b.provider_membership_id where b.id = p_booking
$$;

-- ---------- 內部：預約成立時計算成交費、建立顧客關係 ----------
create or replace function public._on_confirmed(p_booking uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  b bookings; v_existing org_customers; v_new boolean; v_bps int; v_cap int; v_fee bigint; v_free_until timestamptz;
begin
  select * into b from bookings where id = p_booking;
  if b.consumer_user_id is not null then
    select * into v_existing from org_customers where org_id = b.org_id and user_id = b.consumer_user_id;
    v_new := (v_existing.id is null) and b.attribution = 'marketplace';
    if v_existing.id is null then
      insert into org_customers(org_id, user_id, name, created_via)
      select b.org_id, b.consumer_user_id, u.display_name,
             case b.attribution when 'merchant_link' then 'merchant_link' else 'marketplace' end
      from users u where u.id = b.consumer_user_id
      returning * into v_existing;
    end if;
  else
    v_new := false;
  end if;

  v_bps := case when v_new then setting_int('new_client_fee_bps') else 0 end;
  v_fee := (b.price * v_bps) / 10000;
  v_cap := setting_int('new_client_fee_cap');
  if v_cap is not null then v_fee := least(v_fee, v_cap); end if;
  select (value #>> '{}')::timestamptz into v_free_until from platform_settings where key = 'fee_free_until';

  update bookings set is_new_client = v_new, platform_fee_bps = v_bps, platform_fee_amount = v_fee,
         platform_fee_waived = (v_fee > 0 and v_free_until is not null and now() < v_free_until),
         org_customer_id = coalesce(org_customer_id, v_existing.id),
         confirmed_at = coalesce(confirmed_at, now())
   where id = p_booking;
end $$;

-- ---------- 內部：狀態轉移（唯一入口） ----------
create or replace function public._transition(p_booking uuid, p_to text, p_actor_kind text, p_reason text default null,
  p_expected_version int default null)
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  b bookings; v_allowed text[]; v_from text;
begin
  select status into v_from from bookings where id = p_booking for update;
  v_allowed := case p_to
    when 'confirmed' then array['held','requested','awaiting_payment']
    when 'awaiting_payment' then array['requested']
    when 'declined' then array['requested']
    when 'expired' then array['held','requested','awaiting_payment']
    when 'cancelled_by_consumer' then array['held','requested','awaiting_payment','confirmed']
    when 'cancelled_by_provider' then array['requested','awaiting_payment','confirmed']
    when 'checked_in' then array['confirmed']
    when 'completed' then array['checked_in','confirmed']
    when 'no_show' then array['confirmed']
    else null end;
  if v_allowed is null then perform raise_app_error('INVALID_TRANSITION', p_to); end if;

  update bookings set status = p_to, version = version + 1,
         checked_in_at = case when p_to = 'checked_in' then now() else checked_in_at end,
         completed_at  = case when p_to = 'completed' then now() else completed_at end,
         cancelled_at  = case when p_to in ('cancelled_by_consumer','cancelled_by_provider','declined','expired','no_show') then now() else cancelled_at end,
         cancel_reason = case when p_to in ('cancelled_by_consumer','cancelled_by_provider','declined') then p_reason else cancel_reason end
   where id = p_booking and status = any(v_allowed)
     and (p_expected_version is null or version = p_expected_version)
  returning * into b;

  if b.id is null then
    if exists(select 1 from bookings where id = p_booking) then
      perform raise_app_error(case when p_expected_version is not null then 'VERSION_CONFLICT' else 'INVALID_TRANSITION' end, p_to);
    end if;
    perform raise_app_error('NOT_FOUND');
  end if;

  if p_to in ('declined','expired','cancelled_by_consumer','cancelled_by_provider','no_show','completed') then
    update booking_allocations set is_blocking = false where booking_id = p_booking;
  elsif p_to in ('confirmed','checked_in') then
    update booking_allocations set expires_at = null where booking_id = p_booking;
  elsif p_to = 'awaiting_payment' then
    update booking_allocations set expires_at = b.hold_expires_at where booking_id = p_booking;
  end if;

  perform _log_booking_event(p_booking, v_from, p_to, p_actor_kind, p_reason);
  return b;
end $$;

-- 將與指定期間重疊、已過期的占位就地釋放（讓過期保留永遠不會擋住新預約）
create or replace function public._release_expired_overlaps(p_pp uuid, p_period tstzrange) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select distinct a.booking_id from booking_allocations a
           where a.provider_profile_id = p_pp and a.is_blocking and a.expires_at is not null
             and a.expires_at <= now() and a.period && p_period
  loop
    perform _transition(r.booking_id, 'expired', 'system', 'hold_or_request_expired');
  end loop;
end $$;

-- =========================================================
-- 消費者：建立預約
-- =========================================================
create or replace function public.create_booking(
  p_client_request_id uuid,
  p_membership uuid,
  p_location uuid,
  p_service uuid,
  p_starts_at timestamptz,
  p_attribution text default 'marketplace',
  p_note text default null,
  p_reference_images text[] default '{}')
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := require_user();
  b bookings; m memberships; s services; l locations; t record;
  v_mode text; v_status text; v_deposit bigint; v_period tstzrange; v_ends timestamptz; v_policy jsonb;
  v_hold_exp timestamptz; v_req_exp timestamptz; v_alloc_exp timestamptz;
begin
  -- 冪等：同一個請求重送，回傳同一筆
  select * into b from bookings where client_request_id = p_client_request_id;
  if b.id is not null then
    if b.consumer_user_id is distinct from v_uid then perform raise_app_error('FORBIDDEN'); end if;
    return b;
  end if;

  if p_attribution not in ('marketplace','merchant_link') then perform raise_app_error('INVALID_INPUT', 'attribution'); end if;

  select * into m from memberships where id = p_membership and status = 'active' and bookable;
  if m.id is null then perform raise_app_error('NOT_FOUND', 'provider'); end if;
  if m.user_id = v_uid then perform raise_app_error('SELF_BOOKING'); end if;
  select * into l from locations where id = p_location and org_id = m.org_id and status = 'active';
  if l.id is null or not exists (select 1 from membership_locations where membership_id = m.id and location_id = l.id) then
    perform raise_app_error('NOT_FOUND', 'location');
  end if;
  if not exists (select 1 from organizations where id = m.org_id and status = 'active' and verification_status = 'verified') then
    perform raise_app_error('NOT_FOUND', 'organization');
  end if;
  select * into s from services where id = p_service and org_id = m.org_id and is_active;
  select * into t from staff_service_terms(p_membership, p_service);
  if s.id is null or t.duration_min is null then perform raise_app_error('NOT_FOUND', 'service'); end if;

  -- 時間檢查
  v_ends := p_starts_at + make_interval(mins => t.duration_min);
  v_period := tstzrange(p_starts_at - make_interval(mins => t.buffer_before),
                        v_ends + make_interval(mins => t.buffer_after), '[)');
  if p_starts_at < now() + make_interval(mins => l.min_lead_time_min)
     or p_starts_at > now() + make_interval(days => l.max_advance_days)
     or date_bin(make_interval(mins => l.slot_granularity_min), p_starts_at, timestamptz '2000-01-01 00:00+00') <> p_starts_at then
    perform raise_app_error('SLOT_UNAVAILABLE', 'time');
  end if;
  if not (v_period <@ open_windows(p_membership, p_location, p_service,
                                   lower(v_period) - interval '1 minute', upper(v_period) + interval '1 minute')) then
    perform raise_app_error('SLOT_UNAVAILABLE', 'outside_open_hours');
  end if;

  -- 防止惡意占位
  if (select count(*) from bookings where consumer_user_id = v_uid and status in ('held','awaiting_payment')
        and hold_expires_at > now()) >= setting_int('max_active_holds_per_consumer') then
    perform raise_app_error('TOO_MANY_HOLDS');
  end if;

  perform _release_expired_overlaps(m.provider_profile_id, v_period);

  v_mode := effective_booking_mode(p_membership, p_service, p_location);
  v_deposit := case s.deposit_type when 'fixed' then least(s.deposit_value, t.price)
                                   when 'percent' then (t.price * s.deposit_value) / 100 else 0 end;
  select rules into v_policy from cancellation_policies
   where id = coalesce(s.cancellation_policy_id, (select id from cancellation_policies where org_id is null and preset = 'standard'));

  if v_mode = 'request' then
    v_status := 'requested';
    v_req_exp := least(now() + make_interval(mins => setting_int('request_ttl_minutes')), p_starts_at - interval '30 minutes');
    if v_req_exp <= now() then perform raise_app_error('SLOT_UNAVAILABLE', 'too_soon_for_request'); end if;
    v_alloc_exp := v_req_exp;
  elsif v_deposit > 0 then
    v_status := 'held';
    v_hold_exp := now() + make_interval(mins => setting_int('hold_ttl_minutes'));
    v_alloc_exp := v_hold_exp;
  else
    v_status := 'confirmed';
  end if;

  insert into bookings(client_request_id, consumer_user_id, org_id, location_id, provider_membership_id, provider_profile_id,
    service_id, service_name_snapshot, mode, status, starts_at, ends_at, blocked_period, price, price_type, deposit_amount,
    cancellation_policy_snapshot, attribution, source, hold_expires_at, request_expires_at, consumer_note, reference_images, created_by)
  values (p_client_request_id, v_uid, m.org_id, l.id, m.id, m.provider_profile_id,
    s.id, s.name, v_mode, v_status, p_starts_at, v_ends, v_period, t.price, s.price_type, v_deposit,
    v_policy, p_attribution, 'app', v_hold_exp, v_req_exp, nullif(trim(p_note), ''), coalesce(p_reference_images, '{}'), v_uid)
  returning * into b;

  begin
    insert into booking_allocations(booking_id, provider_profile_id, period, is_blocking, expires_at)
    values (b.id, m.provider_profile_id, v_period, true, v_alloc_exp);
  exception when exclusion_violation then
    perform raise_app_error('SLOT_TAKEN');
  end;

  perform _log_booking_event(b.id, null, v_status, 'consumer', null);
  if v_status = 'confirmed' then
    perform _on_confirmed(b.id);
    perform _notify(m.user_id, 'provider_new_booking', b.id);
    perform _notify(v_uid, 'consumer_booking_confirmed', b.id);
  elsif v_status = 'requested' then
    perform _notify(m.user_id, 'provider_new_request', b.id);
  end if;

  select * into b from bookings where id = b.id;
  return b;
end $$;

-- =========================================================
-- 業者：回覆請求（接受 / 婉拒）
-- =========================================================
create or replace function public.can_manage_booking(p_booking uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(
    select 1 from bookings b join memberships m on m.org_id = b.org_id and m.user_id = auth.uid()
    where b.id = p_booking and (
      public.membership_has_permission(m, 'booking.manage_all')
      or (public.membership_has_permission(m, 'booking.manage_own') and m.id = b.provider_membership_id)))
$$;

create or replace function public.provider_respond(p_booking uuid, p_accept boolean, p_reason text default null)
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user(); b bookings;
begin
  if not can_manage_booking(p_booking) then perform raise_app_error('FORBIDDEN'); end if;
  select * into b from bookings where id = p_booking for update;
  if b.status <> 'requested' then perform raise_app_error('INVALID_TRANSITION', b.status); end if;
  if b.request_expires_at <= now() then
    perform _transition(p_booking, 'expired', 'system', 'request_expired');
    perform raise_app_error('REQUEST_EXPIRED');
  end if;

  if not p_accept then
    b := _transition(p_booking, 'declined', 'provider', p_reason);
    perform _notify(b.consumer_user_id, 'consumer_request_declined', b.id);
  elsif b.deposit_amount > 0 then
    update bookings set hold_expires_at = least(now() + interval '30 minutes', starts_at - interval '1 hour') where id = p_booking;
    b := _transition(p_booking, 'awaiting_payment', 'provider', null);
    perform _notify(b.consumer_user_id, 'consumer_request_accepted_pay', b.id);
  else
    b := _transition(p_booking, 'confirmed', 'provider', null);
    perform _on_confirmed(p_booking);
    perform _notify(b.consumer_user_id, 'consumer_booking_confirmed', b.id);
  end if;
  update provider_profiles set last_active_at = now()
   where id = (select provider_profile_id from memberships where user_id = v_uid and org_id = b.org_id limit 1);
  select * into b from bookings where id = p_booking;
  return b;
end $$;

-- =========================================================
-- 取消（消費者或業者）
-- =========================================================
create or replace function public.cancel_booking(p_booking uuid, p_reason text default null)
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user(); b bookings; v_hours numeric; v_pct int := 0; r jsonb;
begin
  select * into b from bookings where id = p_booking for update;
  if b.id is null then perform raise_app_error('NOT_FOUND'); end if;

  if b.consumer_user_id = v_uid then
    -- 依取消政策快照計算可退比例（實際退款由金流服務依此執行）
    v_hours := extract(epoch from (b.starts_at - now())) / 3600;
    for r in select * from jsonb_array_elements(coalesce(b.cancellation_policy_snapshot, '[]'::jsonb))
             order by (value->>'hours_before')::numeric desc loop
      if v_hours >= (r->>'hours_before')::numeric then v_pct := (r->>'refund_pct')::int; exit; end if;
    end loop;
    if b.status in ('held','requested','awaiting_payment') then v_pct := 100; end if;
    update bookings set refund_pct = v_pct where id = p_booking;
    b := _transition(p_booking, 'cancelled_by_consumer', 'consumer', p_reason);
    perform _notify(_provider_user(p_booking), 'provider_booking_cancelled', b.id);
  elsif can_manage_booking(p_booking) then
    update bookings set refund_pct = 100 where id = p_booking;   -- 業者取消：消費者全額退款
    b := _transition(p_booking, 'cancelled_by_provider', 'provider', p_reason);
    perform _notify(b.consumer_user_id, 'consumer_booking_cancelled_by_provider', b.id);
  else
    perform raise_app_error('FORBIDDEN');
  end if;
  select * into b from bookings where id = p_booking;
  return b;
end $$;

-- =========================================================
-- 業者：報到、完成、未到
-- =========================================================
create or replace function public.check_in_booking(p_booking uuid) returns public.bookings
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user();
begin
  if not can_manage_booking(p_booking) then perform raise_app_error('FORBIDDEN'); end if;
  return _transition(p_booking, 'checked_in', 'provider', null);
end $$;

create or replace function public.complete_booking(p_booking uuid) returns public.bookings
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user(); b bookings;
begin
  if not can_manage_booking(p_booking) then perform raise_app_error('FORBIDDEN'); end if;
  b := _transition(p_booking, 'completed', 'provider', null);
  update provider_profiles set completed_count = completed_count + 1, last_active_at = now() where id = b.provider_profile_id;
  update org_customers set visit_count = visit_count + 1, last_visit_at = now(),
         first_visit_at = coalesce(first_visit_at, now()) where id = b.org_customer_id;
  perform _notify(b.consumer_user_id, 'consumer_review_invite', b.id);
  return b;
end $$;

create or replace function public.mark_no_show(p_booking uuid) returns public.bookings
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user(); b bookings;
begin
  if not can_manage_booking(p_booking) then perform raise_app_error('FORBIDDEN'); end if;
  select * into b from bookings where id = p_booking;
  if b.starts_at + interval '15 minutes' > now() then perform raise_app_error('INVALID_TRANSITION', 'too_early_for_no_show'); end if;
  b := _transition(p_booking, 'no_show', 'provider', null);
  update users set no_show_count = no_show_count + 1 where id = b.consumer_user_id;
  return b;
end $$;

-- =========================================================
-- 業者：登記線下客人（電話 / LINE / 現場），一樣占位防撞單
-- =========================================================
create or replace function public.create_walk_in(
  p_client_request_id uuid, p_membership uuid, p_location uuid, p_service uuid, p_starts_at timestamptz,
  p_customer_name text default null, p_customer_phone text default null, p_source text default 'walk_in')
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := require_user(); m memberships; s services; t record; b bookings; v_period tstzrange; v_cust uuid; v_ends timestamptz;
begin
  select * into b from bookings where client_request_id = p_client_request_id;
  if b.id is not null then
    if b.created_by is distinct from v_uid then perform raise_app_error('FORBIDDEN'); end if;
    return b;
  end if;
  if p_source not in ('walk_in','phone','line') then perform raise_app_error('INVALID_INPUT', 'source'); end if;
  select * into m from memberships where id = p_membership and status = 'active';
  if m.id is null or m.provider_profile_id is null then perform raise_app_error('NOT_FOUND', 'provider'); end if;
  if not (has_org_permission(m.org_id, 'booking.manage_all') or (m.user_id = v_uid and has_org_permission(m.org_id, 'booking.manage_own'))) then
    perform raise_app_error('FORBIDDEN');
  end if;
  if not exists (select 1 from locations where id = p_location and org_id = m.org_id) then perform raise_app_error('NOT_FOUND', 'location'); end if;
  select * into s from services where id = p_service and org_id = m.org_id;
  select * into t from staff_service_terms(p_membership, p_service);
  if s.id is null or t.duration_min is null then perform raise_app_error('NOT_FOUND', 'service'); end if;

  v_ends := p_starts_at + make_interval(mins => t.duration_min);
  v_period := tstzrange(p_starts_at - make_interval(mins => t.buffer_before), v_ends + make_interval(mins => t.buffer_after), '[)');

  insert into org_customers(org_id, name, phone_e164, created_via, first_visit_at)
  values (m.org_id, nullif(trim(p_customer_name), ''), nullif(trim(p_customer_phone), ''), 'walk_in', p_starts_at)
  returning id into v_cust;

  insert into bookings(client_request_id, org_customer_id, org_id, location_id, provider_membership_id, provider_profile_id,
    service_id, service_name_snapshot, mode, status, starts_at, ends_at, blocked_period, price, price_type,
    attribution, source, is_new_client, platform_fee_bps, platform_fee_amount, platform_fee_waived,
    walk_in_name, created_by, confirmed_at)
  values (p_client_request_id, v_cust, m.org_id, p_location, m.id, m.provider_profile_id,
    s.id, s.name, 'instant', 'confirmed', p_starts_at, v_ends, v_period, t.price, s.price_type,
    'merchant_entry', p_source, false, 0, 0, false, nullif(trim(p_customer_name), ''), v_uid, now())
  returning * into b;

  perform _release_expired_overlaps(m.provider_profile_id, v_period);
  begin
    insert into booking_allocations(booking_id, provider_profile_id, period) values (b.id, m.provider_profile_id, v_period);
  exception when exclusion_violation then
    perform raise_app_error('SLOT_TAKEN');
  end;
  perform _log_booking_event(b.id, null, 'confirmed', 'provider', p_source);
  update provider_profiles set last_active_at = now() where id = m.provider_profile_id;
  return b;
end $$;

-- =========================================================
-- 業者：一鍵釋出空檔 / 確認班表 / 暫停接單
-- =========================================================
create or replace function public.release_availability(p_membership uuid, p_location uuid,
  p_from timestamptz, p_to timestamptz, p_service_ids uuid[] default null)
returns public.availability_offers
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user(); m memberships; o availability_offers;
begin
  select * into m from memberships where id = p_membership and status = 'active' and bookable;
  if m.id is null then perform raise_app_error('NOT_FOUND', 'provider'); end if;
  if not (has_org_permission(m.org_id, 'schedule.manage_all') or (m.user_id = v_uid and has_org_permission(m.org_id, 'schedule.manage_own'))) then
    perform raise_app_error('FORBIDDEN');
  end if;
  if p_to <= p_from or p_to <= now() or p_to - p_from > interval '16 hours' then perform raise_app_error('INVALID_INPUT', 'period'); end if;
  if not exists (select 1 from membership_locations where membership_id = m.id and location_id = p_location) then
    perform raise_app_error('NOT_FOUND', 'location');
  end if;
  insert into availability_offers(membership_id, provider_profile_id, location_id, period, service_ids, expires_at, created_by)
  values (m.id, m.provider_profile_id, p_location, tstzrange(greatest(p_from, now()), p_to, '[)'), p_service_ids, p_to, v_uid)
  returning * into o;
  update provider_profiles set schedule_confirmed_at = now(), last_active_at = now() where id = m.provider_profile_id;
  return o;
end $$;

create or replace function public.confirm_schedule() returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user();
begin
  update provider_profiles set schedule_confirmed_at = now(), last_active_at = now() where user_id = v_uid;
end $$;

create or replace function public.add_time_block(p_from timestamptz, p_to timestamptz, p_kind text default 'personal', p_note text default null)
returns public.time_blocks
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := require_user(); v_pp uuid; tb time_blocks;
begin
  select id into v_pp from provider_profiles where user_id = v_uid;
  if v_pp is null then perform raise_app_error('FORBIDDEN'); end if;
  if p_to <= p_from or p_kind not in ('time_off','break','personal','walk_in_busy','paused') then perform raise_app_error('INVALID_INPUT'); end if;
  insert into time_blocks(provider_profile_id, period, kind, note, created_by)
  values (v_pp, tstzrange(p_from, p_to, '[)'), p_kind, p_note, v_uid) returning * into tb;
  -- 暫停接單時撤回重疊的釋出空檔
  update availability_offers set status = 'withdrawn' where provider_profile_id = v_pp and status = 'open' and period && tb.period and p_kind = 'paused';
  update provider_profiles set last_active_at = now() where id = v_pp;
  return tb;
end $$;

-- =========================================================
-- 系統排程：清除過期保留 / 請求 / 空檔（Supabase 以 pg_cron 每分鐘執行）
-- =========================================================
create or replace function public.expire_stale() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id, status, consumer_user_id from bookings
           where (status = 'held' and hold_expires_at <= now())
              or (status = 'awaiting_payment' and hold_expires_at <= now())
              or (status = 'requested' and request_expires_at <= now())
           for update skip locked
  loop
    perform _transition(r.id, 'expired', 'system', r.status || '_timeout');
    if r.status = 'requested' then perform _notify(r.consumer_user_id, 'consumer_request_expired', r.id); end if;
    n := n + 1;
  end loop;
  update availability_offers set status = 'expired' where status = 'open' and expires_at <= now();
  return n;
end $$;
