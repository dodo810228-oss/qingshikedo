// 雲端整合測試：用真的 Supabase 專案跑一遍 App 會用到的流程，最後刪除測試資料。
// 執行：SUPABASE_SECRET=... node test/cloud.e2e.mjs（金鑰只在執行時提供，不寫進程式碼）
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';

const cfg = JSON.parse(fs.readFileSync(new URL('../app.json', import.meta.url))).expo.extra;
const URL_ = cfg.supabaseUrl, PUB = cfg.supabasePublishableKey, SECRET = process.env.SUPABASE_SECRET;
if (!SECRET) { console.error('need SUPABASE_SECRET'); process.exit(2); }

const admin = createClient(URL_, SECRET, { auth: { persistSession: false } });
const email = `e2e-${Date.now()}@test.beavia.local`;
const step = (s) => console.log('✓', s);
let userId, orgId;

try {
  // 1. Email 登入連結 → 換成登入狀態（App 實際用的流程是 PKCE，這裡用同一組 token 驗證）
  const { data: link, error: le } = await admin.auth.admin.generateLink({ type: 'magiclink', email, options: { data: { display_name: '測試用戶' } } });
  assert.ifError(le);
  const app = createClient(URL_, PUB, { auth: { persistSession: false } });
  const { data: v, error: ve } = await app.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: link.properties.verification_type });
  assert.ifError(ve);
  userId = v.user.id;
  step('Email 登入連結可以換成登入狀態');

  // 2. 註冊後自動建立個人資料
  const { data: prof } = await app.from('users').select('id, display_name, email, last_active_mode').eq('id', userId).single();
  assert.equal(prof.email, email);
  assert.equal(prof.last_active_mode, 'consumer');
  step('新帳號自動建立個人資料，預設消費者模式');

  // 3. 看不到別人的資料
  const { data: others } = await app.from('users').select('id');
  assert.equal(others.length, 1);
  step('只看得到自己的個人資料');

  // 4. 首頁搜尋（未登入也能用）
  const anon = createClient(URL_, PUB, { auth: { persistSession: false } });
  const { data: near, error: ne } = await anon.rpc('search_nearby', { p_lat: 24.8066, p_lng: 120.99, p_radius_m: 15000, p_category: null, p_from: new Date().toISOString(), p_to: new Date(Date.now() + 86400e3).toISOString(), p_limit: 20 });
  assert.ifError(ne); assert.ok(Array.isArray(near));
  step(`首頁「今天還有空」查詢正常（目前 ${near.length} 位）`);

  // 5. 預約列表（App 的查詢語法）
  const { error: be } = await app.from('bookings').select('id, status, starts_at, service_name_snapshot, price, organizations(name), provider_profiles(public_name)').eq('consumer_user_id', userId);
  assert.ifError(be);
  step('「預約」分頁查詢正常');

  // 6. 沒有業者身分時，不能切到業者模式（App 規則）；成為業者後可以
  const { data: org, error: oe } = await app.rpc('become_provider', { p_kind: 'solo', p_public_name: '測試設計師', p_org_name: 'E2E 測試工作室', p_city: '新竹市', p_district: '東區', p_address: '測試路 1 號', p_area_label: '測試路附近', p_lat: 24.79, p_lng: 121.01, p_is_private_residence: false, p_owner_is_bookable: true });
  assert.ifError(oe);
  orgId = (Array.isArray(org) ? org[0] : org).id;
  const { data: ms, error: me } = await app.from('memberships')
    .select('id, org_id, role, status, bookable, organizations(id, name, kind, verification_status), provider_profiles(id, public_name)')
    .eq('user_id', userId).in('status', ['active', 'invited']);
  assert.ifError(me);
  assert.equal(ms.length, 1);
  assert.equal(ms[0].organizations.name, 'E2E 測試工作室');
  assert.equal(ms[0].organizations.verification_status, 'pending');
  assert.equal(ms[0].provider_profiles.public_name, '測試設計師');
  step('成為業者後，App 讀得到店家與設計師身分（狀態：審核中）');

  // 7. 模式切換寫回伺服器
  const { error: ue } = await app.from('users').update({ last_active_mode: 'provider', last_active_org_id: orgId }).eq('id', userId);
  assert.ifError(ue);
  const { data: p2 } = await app.from('users').select('last_active_mode').eq('id', userId).single();
  assert.equal(p2.last_active_mode, 'provider');
  step('切換模式會記在伺服器（換手機也記得）');

  // 8. 不能改自己的違規次數等敏感欄位
  const { error: se } = await app.from('users').update({ no_show_count: 0, status: 'active' }).eq('id', userId);
  assert.ok(se, '應該被拒絕');
  step('不能修改自己的敏感欄位（例如爽約次數）');

  // 9. 業者今日頁查詢
  const { error: te } = await app.from('bookings').select('id, status, starts_at, ends_at, service_name_snapshot, price, is_new_client, walk_in_name, request_expires_at, consumer_note, users:consumer_user_id(display_name)').eq('provider_membership_id', ms[0].id);
  assert.ifError(te);
  step('業者「今日」頁查詢正常');

  // 10. 未審核的店家不會出現在搜尋
  const { data: pub } = await anon.from('public_providers').select('membership_id').eq('membership_id', ms[0].id);
  assert.equal(pub.length, 0);
  step('未審核的店家不會公開');
  console.log('\nALL PASSED');
} finally {
  // 清除測試資料
  if (orgId) { const { error } = await admin.from('organizations').delete().eq('id', orgId); if (error) console.log('cleanup org:', error.message); }
  if (!userId) { const { data } = await admin.auth.admin.listUsers({ perPage: 200 }); userId = data?.users.find((u) => u.email === email)?.id; }
  if (userId) { const { error } = await admin.auth.admin.deleteUser(userId); if (error) console.log('cleanup user:', error.message); }
  console.log('測試資料已清除');
}
