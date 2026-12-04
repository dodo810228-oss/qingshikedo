-- =========================================================
-- 0200 服務分類、服務、技能、取消政策、班表、封鎖時段、釋出空檔
-- =========================================================

create table public.service_categories (
  code text primary key,
  parent_code text references public.service_categories(code),
  name_zh text not null,
  name_en text not null,
  default_booking_mode text not null default 'instant' check (default_booking_mode in ('instant','request')),
  sort_order int not null default 0,
  requires_health_notice boolean not null default false
);

insert into public.service_categories(code, parent_code, name_zh, name_en, default_booking_mode, sort_order, requires_health_notice) values
 ('hair', null, '美髮', 'Hair', 'instant', 10, false),
 ('hair_wash', 'hair', '洗髮／洗吹', 'Wash & Blow-dry', 'instant', 11, false),
 ('hair_cut', 'hair', '剪髮', 'Haircut', 'instant', 12, false),
 ('hair_color', 'hair', '染髮', 'Color', 'instant', 13, true),
 ('hair_perm', 'hair', '燙髮', 'Perm', 'instant', 14, true),
 ('hair_treatment', 'hair', '護髮', 'Treatment', 'instant', 15, false),
 ('scalp', 'hair', '頭皮護理', 'Scalp care', 'instant', 16, false),
 ('hair_styling', 'hair', '造型', 'Styling', 'request', 17, false),
 ('nail', null, '美甲', 'Nails', 'instant', 20, false),
 ('nail_gel_solid', 'nail', '單色凝膠', 'Solid gel', 'instant', 21, false),
 ('nail_gel_art', 'nail', '造型凝膠', 'Nail art', 'request', 22, false),
 ('nail_removal', 'nail', '卸甲', 'Removal', 'instant', 23, false),
 ('nail_care', 'nail', '手足保養', 'Manicure & pedicure', 'instant', 24, false),
 ('nail_extension', 'nail', '延甲', 'Extensions', 'request', 25, false),
 ('lash_brow', null, '美睫／美眉', 'Lash & brow', 'instant', 30, true),
 ('lash_extension', 'lash_brow', '嫁接睫毛', 'Lash extensions', 'request', 31, true),
 ('lash_refill', 'lash_brow', '補睫', 'Lash refill', 'instant', 32, true),
 ('lash_lift', 'lash_brow', '翹睫', 'Lash lift', 'instant', 33, true),
 ('brow', 'lash_brow', '眉型／霧眉', 'Brows', 'request', 34, true),
 ('facial', null, '臉部保養', 'Facial', 'request', 40, true),
 ('waxing', null, '除毛', 'Hair removal', 'request', 50, true),
 ('massage', null, '按摩／SPA', 'Massage & spa', 'instant', 60, true),
 ('makeup', null, '化妝造型', 'Makeup', 'request', 70, false),
 ('other', null, '其他', 'Other', 'request', 99, false);

create table public.cancellation_policies (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations(id) on delete cascade,  -- null = 平台範本
  preset text check (preset in ('flexible','standard','strict')),
  name text not null,
  rules jsonb not null,   -- [{"hours_before":24,"refund_pct":100},{"hours_before":0,"refund_pct":0}]
  created_at timestamptz not null default now()
);
insert into public.cancellation_policies(org_id, preset, name, rules) values
 (null, 'flexible', '寬鬆：2 小時前取消全額退款', '[{"hours_before":2,"refund_pct":100},{"hours_before":0,"refund_pct":0}]'),
 (null, 'standard', '標準：24 小時前取消全額退款', '[{"hours_before":24,"refund_pct":100},{"hours_before":0,"refund_pct":0}]'),
 (null, 'strict',   '嚴格：48 小時前全額、24 小時前退一半', '[{"hours_before":48,"refund_pct":100},{"hours_before":24,"refund_pct":50},{"hours_before":0,"refund_pct":0}]');

create table public.services (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  category_code text not null references public.service_categories(code),
  name text not null check (length(name) between 1 and 60),
  description text,
  duration_min int not null check (duration_min between 5 and 600),
  buffer_before_min int not null default 0 check (buffer_before_min between 0 and 120),
  buffer_after_min int not null default 0 check (buffer_after_min between 0 and 120),
  -- 價格：不允許只寫「面議」。from 型「起價」最高不得超過基本價 2 倍。
  price_type text not null default 'fixed' check (price_type in ('fixed','from')),
  price_min bigint not null check (price_min >= 0),
  price_max bigint,
  price_note text,                    -- 加價條件說明（from 型必填）
  currency char(3) not null default 'TWD',
  booking_mode text check (booking_mode in ('instant','request')),  -- null = 依分類/分店預設
  deposit_type text not null default 'none' check (deposit_type in ('none','fixed','percent')),
  deposit_value int not null default 0 check (deposit_value >= 0),
  cancellation_policy_id uuid references public.cancellation_policies(id),
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (price_type = 'fixed' and price_max is null
      or price_type = 'from' and price_max is not null and price_max between price_min and price_min * 2
         and price_note is not null and length(price_note) > 0),
  check (deposit_type <> 'percent' or deposit_value <= 100)
);
create index services_org_idx on public.services(org_id) where is_active;
create trigger services_touch before update on public.services for each row execute function touch_updated_at();

-- 誰可以做哪個服務（可覆寫個人價格與時長）
create table public.staff_services (
  membership_id uuid not null references public.memberships(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  price_override bigint check (price_override >= 0),
  duration_override_min int check (duration_override_min between 5 and 600),
  is_enabled boolean not null default true,
  primary key (membership_id, service_id)
);

-- ---------- 班表 ----------
create table public.shift_templates (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.memberships(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_local time not null,
  end_local time not null check (end_local > start_local),
  effective_from date not null default current_date,
  effective_to date
);

create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.memberships(id) on delete cascade,
  provider_profile_id uuid not null references public.provider_profiles(id),
  location_id uuid not null references public.locations(id) on delete cascade,
  period tstzrange not null check (not isempty(period)),
  source text not null default 'template' check (source in ('template','manual')),
  status text not null default 'scheduled' check (status in ('scheduled','cancelled')),
  created_at timestamptz not null default now(),
  constraint shifts_no_overlap_per_person exclude using gist
    (provider_profile_id with =, period with &&) where (status = 'scheduled')
);
create index shifts_lookup on public.shifts using gist (provider_profile_id, period);

-- 不可接客時間（以「人」為鍵，跨組織有效）
create table public.time_blocks (
  id uuid primary key default gen_random_uuid(),
  provider_profile_id uuid not null references public.provider_profiles(id) on delete cascade,
  org_id uuid references public.organizations(id) on delete cascade,
  period tstzrange not null check (not isempty(period)),
  kind text not null check (kind in ('time_off','break','personal','walk_in_busy','external_calendar','paused')),
  source text not null default 'manual' check (source in ('manual','device_calendar','google_calendar','system')),
  note text,
  created_by uuid references public.users(id),
  created_at timestamptz not null default now()
);
create index time_blocks_lookup on public.time_blocks using gist (provider_profile_id, period);

-- 一鍵釋出的空檔（可在班表外額外開放）
create table public.availability_offers (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.memberships(id) on delete cascade,
  provider_profile_id uuid not null references public.provider_profiles(id),
  location_id uuid not null references public.locations(id) on delete cascade,
  period tstzrange not null check (not isempty(period)),
  service_ids uuid[],                         -- null = 所有可做的服務
  released_at timestamptz not null default now(),
  expires_at timestamptz not null,            -- 到期自動下架
  status text not null default 'open' check (status in ('open','expired','withdrawn')),
  created_by uuid references public.users(id)
);
create index offers_lookup on public.availability_offers using gist (provider_profile_id, period) where status = 'open';

-- ---------- 依每週班表產生具體班表 ----------
create or replace function public.generate_shifts(p_membership uuid, p_from date, p_days int default 60)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_count int := 0;
  v_pp uuid;
  r record;
begin
  select provider_profile_id into v_pp from memberships where id = p_membership;
  if v_pp is null then return 0; end if;

  -- 移除未來尚未開始的模板班表後重建（手動班表保留）
  delete from shifts where membership_id = p_membership and source = 'template'
    and lower(period) >= (p_from::timestamp at time zone 'Asia/Taipei');

  for r in
    select t.location_id, l.timezone,
           (d::date + t.start_local) as s_local, (d::date + t.end_local) as e_local
    from shift_templates t
    join locations l on l.id = t.location_id
    cross join generate_series(p_from, p_from + (p_days - 1), interval '1 day') d
    where t.membership_id = p_membership
      and extract(dow from d) = t.weekday
      and d::date >= t.effective_from
      and (t.effective_to is null or d::date <= t.effective_to)
  loop
    begin
      insert into shifts(membership_id, provider_profile_id, location_id, period, source)
      values (p_membership, v_pp, r.location_id,
              tstzrange(r.s_local at time zone r.timezone, r.e_local at time zone r.timezone, '[)'),
              'template');
      v_count := v_count + 1;
    exception when exclusion_violation then
      null; -- 與此人其他店的班表重疊：略過（App 端會提示）
    end;
  end loop;
  return v_count;
end $$;

create or replace function public.shift_templates_regen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform generate_shifts(coalesce(new.membership_id, old.membership_id), current_date, 60);
  return null;
end $$;
create trigger shift_templates_changed after insert or update or delete on public.shift_templates
  for each row execute function public.shift_templates_regen();
