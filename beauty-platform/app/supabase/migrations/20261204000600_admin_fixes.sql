-- 伺服器端（service_role：排程、通知、金流 webhook、管理後台）需要完整存取。
-- 新版 Supabase 不再自動把資料表權限給 service_role，這裡明確授權。
-- service_role 金鑰只存在伺服器，絕不放進 App。
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- 刪除整個店家（管理後台、測試清理）時，連帶刪除成員不應被「店家必須有老闆」擋下
create or replace function public.ensure_org_has_owner() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from organizations where id = old.org_id) then
    return old;  -- 店家本身已被刪除（cascade）
  end if;
  if (tg_op = 'UPDATE' and old.role = 'owner' and old.status = 'active'
      and (new.role <> 'owner' or new.status <> 'active')) or (tg_op = 'DELETE' and old.role = 'owner') then
    if not exists (select 1 from memberships where org_id = old.org_id and role = 'owner'
                   and status = 'active' and id <> old.id) then
      raise exception 'ORG_NEEDS_OWNER' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end $$;
revoke all on function public.ensure_org_has_owner() from public, anon, authenticated;
