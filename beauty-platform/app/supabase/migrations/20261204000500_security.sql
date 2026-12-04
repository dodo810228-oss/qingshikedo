-- =========================================================
-- 0500 資料列安全（RLS）與權限
-- 原則：預設全部拒絕；公開資料只經由安全的 view / RPC；交易寫入只經由 RPC。
-- =========================================================

-- 全部資料表啟用 RLS
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename <> 'spatial_ref_sys' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- 預設收回所有權限，再逐一開放
revoke all on all tables in schema public from anon, authenticated;
-- 只收回「我們自己寫的」函式（不動 PostGIS 等擴充套件的函式）
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- ---------- 公開可讀（未登入也可瀏覽） ----------
grant select on public.service_categories, public.cancellation_policies, public.location_hours to anon, authenticated;
create policy categories_read on public.service_categories for select using (true);
create policy policies_read on public.cancellation_policies for select using (org_id is null or true);
create policy hours_read on public.location_hours for select using (true);

grant select on public.public_locations, public.public_providers to anon, authenticated;

-- 服務：已審核店家的啟用服務公開；成員可看全部
grant select on public.services, public.staff_services to anon, authenticated;
create policy services_read on public.services for select using (
  (is_active and exists (select 1 from organizations o where o.id = org_id and o.status = 'active' and o.verification_status = 'verified'))
  or is_org_member(org_id));
create policy staff_services_read on public.staff_services for select using (true);

-- 設計師檔案：公開（敏感欄位不在此表）
grant select on public.provider_profiles to anon, authenticated;
create policy provider_profiles_read on public.provider_profiles for select using (status = 'active' or user_id = auth.uid());

-- 作品：公開作品可讀
grant select on public.portfolio_items to anon, authenticated;
create policy portfolio_read on public.portfolio_items for select using (
  (status = 'active' and visibility = 'public')
  or author_provider_profile_id in (select id from provider_profiles where user_id = auth.uid())
  or (org_id is not null and is_org_member(org_id)));

-- 評價：已發布者公開
grant select on public.reviews to anon, authenticated;
create policy reviews_read on public.reviews for select using (status = 'published' or consumer_user_id = auth.uid() or is_org_member(org_id));

-- ---------- 自己的資料 ----------
grant select, update (display_name, avatar_path, locale, last_active_mode, last_active_org_id) on public.users to authenticated;
create policy users_self_read on public.users for select using (id = auth.uid());
create policy users_self_update on public.users for update using (id = auth.uid()) with check (id = auth.uid());

grant update (public_name, bio, specialties, years_experience, instagram_handle, avatar_path, slug) on public.provider_profiles to authenticated;
create policy provider_profiles_self_update on public.provider_profiles for update using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, delete on public.consents, public.favorites, public.provider_followers to authenticated;
create policy consents_self on public.consents for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy favorites_self on public.favorites for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy followers_self on public.provider_followers for all using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.device_tokens to authenticated;
create policy device_tokens_self on public.device_tokens for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- 組織、分店、成員（成員可讀；依權限可寫） ----------
grant select, update (name, legal_name, tax_id, customer_ownership_policy) on public.organizations to authenticated;
create policy orgs_member_read on public.organizations for select using (is_org_member(id) or is_platform_admin());
create policy orgs_update on public.organizations for update using (has_org_permission(id, 'org.settings.manage'))
  with check (has_org_permission(id, 'org.settings.manage'));

grant select, update (name, address_line2, public_area_label, phone_e164, default_booking_mode, slot_granularity_min,
  min_lead_time_min, max_advance_days, parking_note, photos, status) on public.locations to authenticated;
create policy locations_member_read on public.locations for select using (is_org_member(org_id) or is_platform_admin());
create policy locations_update on public.locations for update using (has_org_permission(org_id, 'location.manage'))
  with check (has_org_permission(org_id, 'location.manage'));

grant insert, delete on public.location_hours to authenticated;
create policy hours_write on public.location_hours for insert with check (
  has_org_permission((select org_id from locations where id = location_id), 'location.manage'));
create policy hours_delete on public.location_hours for delete using (
  has_org_permission((select org_id from locations where id = location_id), 'location.manage'));

grant select on public.memberships, public.membership_locations to authenticated;
create policy memberships_read on public.memberships for select using (user_id = auth.uid() or is_org_member(org_id));
create policy membership_locations_read on public.membership_locations for select using (
  exists (select 1 from memberships m where m.id = membership_id and (m.user_id = auth.uid() or is_org_member(m.org_id))));

grant select on public.org_invites to authenticated;
create policy invites_read on public.org_invites for select using (has_org_permission(org_id, 'org.members.manage'));

-- 服務與技能：有 service.manage 權限才能改
grant insert, update, delete on public.services to authenticated;
create policy services_write on public.services for insert with check (has_org_permission(org_id, 'service.manage'));
create policy services_update on public.services for update using (has_org_permission(org_id, 'service.manage'))
  with check (has_org_permission(org_id, 'service.manage'));
create policy services_delete on public.services for delete using (has_org_permission(org_id, 'service.manage'));

grant insert, update, delete on public.staff_services to authenticated;
create policy staff_services_write on public.staff_services for insert with check (
  has_org_permission((select org_id from memberships where id = membership_id), 'service.manage'));
create policy staff_services_update on public.staff_services for update using (
  has_org_permission((select org_id from memberships where id = membership_id), 'service.manage'));
create policy staff_services_delete on public.staff_services for delete using (
  has_org_permission((select org_id from memberships where id = membership_id), 'service.manage'));

-- 班表：自己的（schedule.manage_own）或全店（schedule.manage_all）
create or replace function public.can_manage_schedule(p_membership uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from memberships m where m.id = p_membership
    and (has_org_permission(m.org_id, 'schedule.manage_all')
         or (m.user_id = auth.uid() and has_org_permission(m.org_id, 'schedule.manage_own'))))
$$;
grant select, insert, update, delete on public.shift_templates to authenticated;
create policy shift_templates_rw on public.shift_templates for all using (can_manage_schedule(membership_id))
  with check (can_manage_schedule(membership_id));

grant select on public.shifts, public.availability_offers to authenticated;
create policy shifts_read on public.shifts for select using (
  exists (select 1 from memberships m where m.id = membership_id and is_org_member(m.org_id)));
create policy offers_read on public.availability_offers for select using (
  exists (select 1 from memberships m where m.id = membership_id and is_org_member(m.org_id)));

grant select, delete on public.time_blocks to authenticated;
create policy time_blocks_read on public.time_blocks for select using (
  provider_profile_id in (select id from provider_profiles where user_id = auth.uid()) or (org_id is not null and is_org_member(org_id)));
create policy time_blocks_delete on public.time_blocks for delete using (
  provider_profile_id in (select id from provider_profiles where user_id = auth.uid()));

-- ---------- 預約（只能經 RPC 寫入） ----------
grant select on public.bookings, public.booking_events to authenticated;
create or replace function public.can_view_booking(p_booking uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from bookings b where b.id = p_booking and (
    b.consumer_user_id = auth.uid()
    or has_org_permission(b.org_id, 'booking.view_all')
    or exists (select 1 from memberships m where m.id = b.provider_membership_id and m.user_id = auth.uid())))
$$;
create policy bookings_read on public.bookings for select using (
  consumer_user_id = auth.uid()
  or has_org_permission(org_id, 'booking.view_all')
  or exists (select 1 from memberships m where m.id = provider_membership_id and m.user_id = auth.uid()));
create policy booking_events_read on public.booking_events for select using (can_view_booking(booking_id));

grant select, update (tags, notes) on public.org_customers to authenticated;
create policy org_customers_read on public.org_customers for select using (
  has_org_permission(org_id, 'customer.view_all')
  or exists (select 1 from bookings b join memberships m on m.id = b.provider_membership_id
             where b.org_customer_id = org_customers.id and m.user_id = auth.uid()));
create policy org_customers_update on public.org_customers for update using (has_org_permission(org_id, 'customer.view_all'));

-- 作品：作者本人或有店家作品權限者可新增/修改
grant insert, update on public.portfolio_items to authenticated;
create policy portfolio_insert on public.portfolio_items for insert with check (
  created_by_user_id = auth.uid() and (
    author_provider_profile_id in (select id from provider_profiles where user_id = auth.uid())
    or (org_id is not null and has_org_permission(org_id, 'portfolio.manage_org')
        and exists (select 1 from memberships m where m.org_id = portfolio_items.org_id
                    and m.provider_profile_id = author_provider_profile_id and m.status = 'active'))));
create policy portfolio_update on public.portfolio_items for update using (
  author_provider_profile_id in (select id from provider_profiles where user_id = auth.uid())
  or (org_id is not null and has_org_permission(org_id, 'portfolio.manage_org')));

-- ---------- 平台內部 ----------
create policy admin_audit_read on public.audit_logs for select using (is_platform_admin());
grant select on public.audit_logs to authenticated;
create policy admin_settings_read on public.platform_settings for select using (true);
grant select on public.platform_settings to anon, authenticated;
-- notification_outbox、webhook 等只由伺服器（service_role）存取：不開放任何 policy。

-- ---------- 可呼叫的 RPC（其餘內部函式一律不開放） ----------
grant execute on function
  public.get_available_slots(uuid, uuid, uuid, timestamptz, timestamptz),
  public.search_nearby(double precision, double precision, int, text, timestamptz, timestamptz, int),
  public.effective_booking_mode(uuid, uuid, uuid)
to anon, authenticated;

grant execute on function
  public.create_booking(uuid, uuid, uuid, uuid, timestamptz, text, text, text[]),
  public.provider_respond(uuid, boolean, text),
  public.cancel_booking(uuid, text),
  public.check_in_booking(uuid),
  public.complete_booking(uuid),
  public.mark_no_show(uuid),
  public.create_walk_in(uuid, uuid, uuid, uuid, timestamptz, text, text, text),
  public.release_availability(uuid, uuid, timestamptz, timestamptz, uuid[]),
  public.confirm_schedule(),
  public.add_time_block(timestamptz, timestamptz, text, text),
  public.become_provider(text, text, text, text, text, text, text, double precision, double precision, boolean, boolean),
  public.submit_for_review(uuid),
  public.admin_review_org(uuid, boolean, text),
  public.create_org_invite(uuid, text, uuid),
  public.accept_org_invite(text, text),
  public.end_membership(uuid, text),
  public.create_review(uuid, int, text[], text, text[], boolean),
  public.reply_review(uuid, text),
  public.get_booking_address(uuid),
  public.has_org_permission(uuid, text),
  public.is_org_member(uuid)
to authenticated;

-- RLS policy 內使用的輔助函式需要可執行
grant execute on function public.is_platform_admin(), public.can_manage_schedule(uuid), public.can_view_booking(uuid),
  public.membership_has_permission(public.memberships, text), public.role_permissions(text) to anon, authenticated;
grant execute on function public.has_org_permission(uuid, text), public.is_org_member(uuid) to anon;

-- 伺服器排程用
grant execute on function public.expire_stale(), public.generate_shifts(uuid, date, int) to service_role;
