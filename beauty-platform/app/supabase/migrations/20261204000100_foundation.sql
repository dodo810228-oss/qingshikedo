-- =========================================================
-- 0100 基礎：擴充套件、使用者、設計師檔案、組織、分店、成員與權限
-- =========================================================
create extension if not exists pgcrypto;
create extension if not exists btree_gist;
create extension if not exists citext;
create extension if not exists postgis;

-- ---------- 共用 ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

-- 平台交易規則（修改需 admin；AI 不可自行修改）
create table public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.platform_settings(key, value) values
  ('new_client_fee_bps', '1500'),          -- 平台新客成交費 15%（待創辦人最終確認）
  ('new_client_fee_cap', 'null'),          -- 單筆上限（null = 不設上限）
  ('fee_free_until', '"2027-12-31T23:59:59+08:00"'), -- 種子期免成交費截止（上線後依實際日期調整）
  ('hold_ttl_minutes', '10'),
  ('request_ttl_minutes', '30'),
  ('max_active_holds_per_consumer', '2'),
  ('stale_schedule_days', '7'),
  ('private_studio_forced_request_count', '3');

create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from platform_admins where user_id = auth.uid())
$$;

create or replace function public.setting_int(p_key text) returns int
language sql stable security definer set search_path = public as $$
  select nullif(value::text, 'null')::int from platform_settings where key = p_key
$$;

-- ---------- 使用者 ----------
create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  avatar_path text,
  phone_e164 text unique,
  email citext,
  locale text not null default 'zh-TW',
  timezone text not null default 'Asia/Taipei',
  country_code char(2) not null default 'TW',
  last_active_mode text not null default 'consumer' check (last_active_mode in ('consumer','provider')),
  last_active_org_id uuid,
  status text not null default 'active' check (status in ('active','suspended','deleted')),
  no_show_count int not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger users_touch before update on public.users for each row execute function touch_updated_at();

-- 新註冊自動建立 public.users
create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.users(id, display_name, email, phone_e164)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'display_name', new.raw_user_meta_data->>'full_name', ''),
          new.email, nullif(new.phone, ''))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  purpose text not null check (purpose in ('terms','privacy','marketing_push','line_notify','share_with_stylist','portrait')),
  version text not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);

-- ---------- 設計師個人檔案（跟著人走） ----------
create table public.provider_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users(id) on delete cascade,
  public_name text not null check (length(public_name) between 1 and 60),
  slug citext unique,
  bio text,
  specialties text[] not null default '{}',
  years_experience int check (years_experience between 0 and 80),
  instagram_handle text,
  avatar_path text,
  identity_verification_status text not null default 'unverified'
    check (identity_verification_status in ('unverified','pending','verified','rejected')),
  rating_avg numeric(3,2),
  rating_count int not null default 0,
  completed_count int not null default 0,
  reliability_score numeric(5,2) not null default 80,
  schedule_confirmed_at timestamptz,
  last_active_at timestamptz,
  status text not null default 'active' check (status in ('active','hidden','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger provider_profiles_touch before update on public.provider_profiles for each row execute function touch_updated_at();

-- ---------- 組織（店家 / 個人工作室） ----------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('salon','solo')),
  name text not null check (length(name) between 1 and 80),
  slug citext unique,
  legal_name text,
  tax_id text,
  country_code char(2) not null default 'TW',
  currency char(3) not null default 'TWD',
  timezone text not null default 'Asia/Taipei',
  verification_status text not null default 'draft'
    check (verification_status in ('draft','pending','verified','rejected')),
  status text not null default 'active' check (status in ('active','paused','suspended','closed')),
  payout_account_ref text,           -- 綠界子商店代號（不存銀行帳號）
  customer_ownership_policy text not null default 'org_owned'
    check (customer_ownership_policy in ('org_owned','stylist_owned')),
  created_by uuid not null references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger organizations_touch before update on public.organizations for each row execute function touch_updated_at();

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  city text not null,                -- 例：新竹市、新竹縣
  district text not null,            -- 例：東區、竹北市
  address_line1 text not null,       -- 完整地址（私宅僅成員與已確認預約者可見）
  address_line2 text,
  public_area_label text,            -- 公開的大致區域，例：「關新路附近」
  geo geography(Point,4326),
  geo_public geography(Point,4326),  -- 私宅 = 偏移後座標
  is_private_residence boolean not null default false,
  phone_e164 text,
  timezone text not null default 'Asia/Taipei',
  default_booking_mode text not null default 'instant' check (default_booking_mode in ('instant','request')),
  slot_granularity_min int not null default 15 check (slot_granularity_min in (5,10,15,30)),
  min_lead_time_min int not null default 30 check (min_lead_time_min between 0 and 1440),
  max_advance_days int not null default 60 check (max_advance_days between 1 and 365),
  parking_note text,
  photos text[] not null default '{}',
  verification_status text not null default 'draft'
    check (verification_status in ('draft','pending','verified','rejected')),
  status text not null default 'active' check (status in ('active','paused','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index locations_geo_public_idx on public.locations using gist (geo_public);
create index locations_org_idx on public.locations(org_id);
create trigger locations_touch before update on public.locations for each row execute function touch_updated_at();

create table public.location_hours (
  location_id uuid not null references public.locations(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),  -- 0 = 週日
  opens time not null,
  closes time not null check (closes > opens),
  primary key (location_id, weekday, opens)
);

-- ---------- 成員關係（人 ↔ 組織） ----------
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  provider_profile_id uuid references public.provider_profiles(id),
  role text not null check (role in ('owner','manager','stylist','front_desk','chair_renter')),
  permission_overrides jsonb not null default '{"grant":[],"revoke":[]}'::jsonb,
  employment_type text not null default 'employee'
    check (employment_type in ('owner','employee','commission','chair_rental')),
  bookable boolean not null default false,
  start_date date not null default current_date,
  end_date date,
  status text not null default 'active' check (status in ('invited','active','suspended','ended')),
  invited_by uuid references public.users(id),
  ended_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not bookable or provider_profile_id is not null)
);
create unique index memberships_one_live_per_org on public.memberships(org_id, user_id)
  where status in ('invited','active');
create index memberships_user_idx on public.memberships(user_id) where status = 'active';
create trigger memberships_touch before update on public.memberships for each row execute function touch_updated_at();

create table public.membership_locations (
  membership_id uuid not null references public.memberships(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  primary key (membership_id, location_id)
);

create table public.org_invites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
  role text not null default 'stylist' check (role in ('manager','stylist','front_desk','chair_renter')),
  location_id uuid references public.locations(id),
  phone_e164 text,
  created_by uuid not null references public.users(id),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_by uuid references public.users(id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- 權限 ----------
create or replace function public.role_permissions(p_role text) returns text[]
language sql immutable as $$
  select case p_role
    when 'owner' then array['org.settings.manage','org.billing.manage','org.members.manage','location.manage',
      'schedule.manage_all','schedule.manage_own','booking.view_all','booking.manage_all','booking.manage_own',
      'service.manage','customer.view_all','customer.view_own','customer.export','finance.view_all','finance.view_own',
      'review.reply','portfolio.manage_org']
    when 'manager' then array['org.members.manage','location.manage','schedule.manage_all','schedule.manage_own',
      'booking.view_all','booking.manage_all','booking.manage_own','service.manage','customer.view_all','customer.view_own',
      'finance.view_all','finance.view_own','review.reply','portfolio.manage_org']
    when 'stylist' then array['schedule.manage_own','booking.manage_own','customer.view_own','finance.view_own','review.reply']
    when 'chair_renter' then array['schedule.manage_own','booking.manage_own','customer.view_own','finance.view_own','review.reply','service.manage']
    when 'front_desk' then array['booking.view_all','booking.manage_all','schedule.manage_all','customer.view_all']
    else array[]::text[] end
$$;

create or replace function public.membership_has_permission(m public.memberships, p_permission text) returns boolean
language sql stable as $$
  select m.status = 'active'
     and current_date >= m.start_date
     and (m.end_date is null or current_date <= m.end_date)
     and not (coalesce(m.permission_overrides->'revoke','[]'::jsonb) ? p_permission)
     and ( p_permission = any(public.role_permissions(m.role))
           or coalesce(m.permission_overrides->'grant','[]'::jsonb) ? p_permission )
$$;

create or replace function public.has_org_permission(p_org uuid, p_permission text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(
    select 1 from memberships m
    where m.org_id = p_org and m.user_id = auth.uid()
      and public.membership_has_permission(m, p_permission))
$$;

create or replace function public.is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from memberships m where m.org_id = p_org and m.user_id = auth.uid()
                and m.status = 'active' and (m.end_date is null or m.end_date >= current_date))
$$;

-- 每個組織至少保留一位有效 owner
create or replace function public.ensure_org_has_owner() returns trigger
language plpgsql as $$
begin
  if (tg_op = 'UPDATE' and old.role = 'owner' and old.status = 'active'
      and (new.role <> 'owner' or new.status <> 'active')) or (tg_op = 'DELETE' and old.role = 'owner') then
    if not exists (select 1 from memberships where org_id = old.org_id and role = 'owner'
                   and status = 'active' and id <> old.id) then
      raise exception 'ORG_NEEDS_OWNER' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger memberships_keep_owner before update or delete on public.memberships
  for each row execute function public.ensure_org_has_owner();

-- ---------- 稽核 ----------
create table public.audit_logs (
  id bigserial primary key,
  actor_user_id uuid,
  org_id uuid,
  action text not null,
  target_type text,
  target_id uuid,
  diff jsonb,
  created_at timestamptz not null default now()
);
