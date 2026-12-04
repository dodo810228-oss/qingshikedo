import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, seedSoloStylist, taipei, expectError, uuid } from './helpers.js';

let db;
before(async () => { db = await freshDb('bp_test_flows'); });
after(async () => { await db?.close(); });

const book = (S, uid, startsAt, svc) => db.rpc(uid, 'create_booking', [
  uuid(), S.membership.id, S.location.id, svc || S.service.id, startsAt, 'marketplace', '想做跟參考圖一樣', []]);

test('需確認服務：送出請求 → 業者接受 → 成立；請求期間也會占位', async () => {
  const S = await seedSoloStylist(db, { name: 'Art', category: 'nail_gel_art', serviceName: '造型凝膠', duration: 120, price: 1800 });
  const u = await db.newUser('req'), v = await db.newUser('req2');
  const t = await taipei(db, 2, '13:00');
  const [r] = await book(S, u, t);
  assert.equal(r.mode, 'request');
  assert.equal(r.status, 'requested');
  await expectError(book(S, v, t), 'SLOT_TAKEN');            // 請求中也不能被別人搶
  const [ok] = await db.rpc(S.owner, 'provider_respond', [r.id, true, null]);
  assert.equal(ok.status, 'confirmed');
  assert.equal(ok.is_new_client, true);
});

test('需確認服務：業者婉拒後時段釋放；逾時未回覆自動過期', async () => {
  const S = await seedSoloStylist(db, { name: 'Lash', category: 'lash_extension', serviceName: '嫁接睫毛', duration: 90, price: 1500 });
  const u = await db.newUser('d1'), v = await db.newUser('d2');
  const t = await taipei(db, 3, '14:00');
  const [r] = await book(S, u, t);
  const [d] = await db.rpc(S.owner, 'provider_respond', [r.id, false, '當天有事']);
  assert.equal(d.status, 'declined');
  const [r2] = await book(S, v, t);
  assert.equal(r2.status, 'requested', '婉拒後別人可以約同一時段');

  // 模擬 30 分鐘過去
  await db.sql(`update bookings set request_expires_at = now() - interval '1 minute' where id = $1`, [r2.id]);
  await db.sql(`update booking_allocations set expires_at = now() - interval '1 minute' where booking_id = $1`, [r2.id]);
  const [{ expire_stale: n }] = await db.sql(`select public.expire_stale()`);
  assert.ok(n >= 1);
  const [after] = await db.sql(`select status from bookings where id = $1`, [r2.id]);
  assert.equal(after.status, 'expired');
  await expectError(db.rpc(S.owner, 'provider_respond', [r2.id, true, null]), 'INVALID_TRANSITION');
});

test('過期的請求就算排程還沒跑，也不會擋住新預約', async () => {
  const S = await seedSoloStylist(db, { name: 'Brow', category: 'brow', serviceName: '霧眉', duration: 120, price: 6000 });
  const u = await db.newUser('e1'), v = await db.newUser('e2');
  const t = await taipei(db, 4, '15:00');
  const [r] = await book(S, u, t);
  await db.sql(`update bookings set request_expires_at = now() - interval '1 minute' where id = $1`, [r.id]);
  await db.sql(`update booking_allocations set expires_at = now() - interval '1 minute' where booking_id = $1`, [r.id]);
  const [r2] = await book(S, v, t);
  assert.equal(r2.status, 'requested');
  const [old] = await db.sql(`select status from bookings where id = $1`, [r.id]);
  assert.equal(old.status, 'expired');
});

test('需付訂金：先保留 10 分鐘（held），每人最多同時保留 2 筆', async () => {
  const S = await seedSoloStylist(db, { name: 'Dep', depositType: 'fixed', depositValue: 300 });
  const u = await db.newUser('dep');
  const [h] = await book(S, u, await taipei(db, 2, '11:00'));
  assert.equal(h.status, 'held');
  assert.equal(Number(h.deposit_amount), 300);
  await book(S, u, await taipei(db, 2, '12:00'));
  await expectError(book(S, u, await taipei(db, 2, '13:00')), 'TOO_MANY_HOLDS');
});

test('空檔太久沒確認 → 自動改為需確認；按「確認班表」恢復即時', async () => {
  const S = await seedSoloStylist(db, { name: 'Stale' });
  await db.sql(`update provider_profiles set schedule_confirmed_at = now() - interval '8 days' where id = $1`, [S.membership.provider_profile_id]);
  const [{ effective_booking_mode: m1 }] = await db.sql(`select effective_booking_mode($1,$2,$3)`, [S.membership.id, S.service.id, S.location.id]);
  assert.equal(m1, 'request');
  await db.rpc(S.owner, 'confirm_schedule');
  const [{ effective_booking_mode: m2 }] = await db.sql(`select effective_booking_mode($1,$2,$3)`, [S.membership.id, S.service.id, S.location.id]);
  assert.equal(m2, 'instant');
});

test('私人工作室：前 3 筆強制需確認；地址只在預約成立後給該消費者', async () => {
  const S = await seedSoloStylist(db, { name: 'Home', private: true });
  const [pub] = await db.as(null, `select * from public_locations where id = $1`, [S.location.id]);
  assert.equal(pub.address_line1, null, '公開資料不含門牌');
  assert.equal(pub.public_area_label, '關新路附近');
  // 公開座標與真實座標距離 300–500m
  const [{ d }] = await db.sql(`select st_distance(geo, geo_public) d from locations where id = $1`, [S.location.id]);
  assert.ok(d >= 290 && d <= 510, `偏移距離 ${d}`);
  // 一般使用者不能直接讀分店表
  const u = await db.newUser('home');
  assert.equal((await db.as(u, `select * from locations where id = $1`, [S.location.id])).length, 0);

  const [r] = await book(S, u, await taipei(db, 3, '12:00'));
  assert.equal(r.mode, 'request');
  assert.equal((await db.rpc(u, 'get_booking_address', [r.id])).length, 0, '尚未確認不給地址');
  await db.rpc(S.owner, 'provider_respond', [r.id, true, null]);
  const [addr] = await db.rpc(u, 'get_booking_address', [r.id]);
  assert.equal(addr.address_line1, '關新路 100 號 5 樓');
  const stranger = await db.newUser('peek');
  assert.equal((await db.rpc(stranger, 'get_booking_address', [r.id])).length, 0);
});

test('一鍵釋出空檔：在班表外額外開放，到期自動下架', async () => {
  const S = await seedSoloStylist(db, { name: 'Night' });
  const from = await taipei(db, 1, '20:00'), to = await taipei(db, 1, '22:00');
  await db.rpc(S.owner, 'release_availability', [S.membership.id, S.location.id, from, to, null]);
  const slots = await db.rpc(null, 'get_available_slots', [S.membership.id, S.location.id, S.service.id, from, to]);
  assert.equal(slots[0].slot_start.toISOString(), from.toISOString());
  assert.equal(slots.at(-1).slot_start.toISOString(), (await taipei(db, 1, '21:00')).toISOString());
  const u = await db.newUser('night');
  const [b] = await book(S, u, await taipei(db, 1, '20:30'));
  assert.equal(b.status, 'confirmed');
  const stranger = await db.newUser('s');
  await expectError(db.rpc(stranger, 'release_availability', [S.membership.id, S.location.id, from, to, null]), 'FORBIDDEN');
});

test('店家邀請設計師 → 設計師加入 → 可被預約；同一人跨店也不會被重複預約', async () => {
  // 店家（老闆不接客）
  const owner = await db.newUser('salon-owner');
  const admin = (await db.sql(`select user_id from platform_admins limit 1`))[0].user_id;
  const [salon] = await db.rpc(owner, 'become_provider', ['salon', null, '光合 Hair', '新竹縣', '竹北市', '光明六路 1 號', '高鐵站附近', 24.81, 121.03, false, false]);
  const [loc] = await db.as(owner, `select * from locations where org_id = $1`, [salon.id]);
  const [svc] = await db.as(owner, `insert into services(org_id, category_code, name, duration_min, price_min) values ($1,'hair_wash','洗髮＋頭皮按摩',45,450) returning *`, [salon.id]);
  const [inv] = await db.rpc(owner, 'create_org_invite', [salon.id, 'stylist', null]);

  // 一位已經有個人工作室的設計師，也加入這家店（兼職）
  const S = await seedSoloStylist(db, { name: 'Ruby', category: 'hair_cut', serviceName: '剪髮', price: 800 });
  const [m] = await db.rpc(S.owner, 'accept_org_invite', [inv.code, 'Ruby']);
  assert.equal(m.provider_profile_id, S.membership.provider_profile_id, '同一個人沿用同一份個人檔案');
  await db.as(owner, `insert into staff_services(membership_id, service_id) values ($1,$2)`, [m.id, svc.id]);
  await db.as(owner, `insert into shift_templates(membership_id, location_id, weekday, start_local, end_local)
                      select $1, $2, d, '08:00', '11:00' from generate_series(0,6) d`, [m.id, loc.id]);
  // 同一人在兩家店的班表不能重疊（個人工作室 11:00 起），所以店裡排 08:00–11:00
  const [{ n: shiftCount }] = await db.sql(`select count(*)::int n from shifts where membership_id = $1`, [m.id]);
  assert.ok(shiftCount >= 55);
  await db.rpc(owner, 'submit_for_review', [salon.id]);
  await db.rpc(admin, 'admin_review_org', [salon.id, true, null]);

  // 店員權限：只能管自己，不能改服務價格
  await expectError(db.as(S.owner, `update services set price_min = 1 where id = $1 returning id`, [svc.id]).then(r => { if (!r.length) throw new Error('RLS_BLOCKED'); }), 'RLS_BLOCKED');

  // 設計師在店裡上班的 09:00–10:00，又在個人工作室額外釋出空檔 → 兩邊都顯示有空
  const a = await db.newUser('cross-a'), b = await db.newUser('cross-b');
  const t = await taipei(db, 2, '09:00');
  await db.rpc(S.owner, 'release_availability', [S.membership.id, S.location.id, t, await taipei(db, 2, '10:00'), null]);
  const [first] = await db.rpc(a, 'create_booking', [uuid(), m.id, loc.id, svc.id, t, 'marketplace', null, []]);
  assert.equal(first.status, 'confirmed');
  // 同一個人，另一家店的同一時段 → 必須被擋
  await expectError(book(S, b, t), 'SLOT_TAKEN');
  const [ok] = await db.rpc(b, 'create_booking', [uuid(), m.id, loc.id, svc.id, await taipei(db, 2, '10:00'), 'marketplace', null, []]);
  assert.equal(ok.status, 'confirmed');
  // 店家老闆看得到店裡的預約
  assert.equal((await db.as(owner, `select * from bookings where id = $1`, [ok.id])).length, 1);

  // 設計師離職：店家不能再接到他的預約，但他的個人檔案與評價還在
  await db.rpc(S.owner, 'end_membership', [m.id, '離職']);
  await expectError(db.rpc(b, 'create_booking', [uuid(), m.id, loc.id, svc.id, await taipei(db, 3, '10:00'), 'marketplace', null, []]), 'NOT_FOUND');
  const [pp] = await db.as(null, `select public_name from provider_profiles where id = $1`, [S.membership.provider_profile_id]);
  assert.equal(pp.public_name, 'Ruby');
});

test('附近搜尋：依距離排序、依分類過濾、顯示最早可約時間', async () => {
  const near = await seedSoloStylist(db, { name: 'Near', category: 'scalp', serviceName: '頭皮 SPA', lat: 24.8000, lng: 121.0100 });
  const far = await seedSoloStylist(db, { name: 'Far', category: 'scalp', serviceName: '頭皮 SPA', lat: 24.8300, lng: 121.0100 });
  const from = await taipei(db, 1, '00:00'), to = await taipei(db, 2, '00:00');
  const res = await db.rpc(null, 'search_nearby', [24.8000, 121.0100, 5000, 'scalp', from, to, 30]);
  const names = res.map(r => r.public_name);
  assert.deepEqual(names.filter(n => n === 'Near' || n === 'Far'), ['Near', 'Far']);
  assert.equal(res[0].next_slot.toISOString(), (await taipei(db, 1, '11:00')).toISOString());
  const nails = await db.rpc(null, 'search_nearby', [24.8000, 121.0100, 5000, 'nail', from, to, 30]);
  assert.ok(!nails.some(r => r.public_name === 'Near'));
  const tight = await db.rpc(null, 'search_nearby', [24.8000, 121.0100, 1000, 'scalp', from, to, 30]);
  assert.ok(!tight.some(r => r.public_name === 'Far'), '超出半徑不顯示');
});

test('尚未審核的業者不會出現在搜尋，也不能被預約', async () => {
  const owner = await db.newUser('pending');
  const [org] = await db.rpc(owner, 'become_provider', ['solo', 'Pending', 'Pending Studio', '新竹市', '北區', '中正路 1 號', '城隍廟附近', 24.80, 120.97, false, true]);
  const pub = await db.as(null, `select * from public_providers where org_id = $1`, [org.id]);
  assert.equal(pub.length, 0);
  const stranger = await db.newUser('x');
  await expectError(db.rpc(stranger, 'admin_review_org', [org.id, true, null]), 'FORBIDDEN');
});

test('「起價」不得超過基本價 2 倍，且必須寫加價條件；不允許只寫面議', async () => {
  const S = await seedSoloStylist(db, { name: 'Price' });
  await expectError(db.as(S.owner, `insert into services(org_id, category_code, name, duration_min, price_type, price_min, price_max, price_note)
     values ($1,'hair_color','染髮',120,'from',2000,5000,'長髮加價')`, [S.org.id]), 'check constraint');
  await expectError(db.as(S.owner, `insert into services(org_id, category_code, name, duration_min, price_type, price_min, price_max)
     values ($1,'hair_color','染髮',120,'from',2000,3000)`, [S.org.id]), 'check constraint');
  const [ok] = await db.as(S.owner, `insert into services(org_id, category_code, name, duration_min, price_type, price_min, price_max, price_note)
     values ($1,'hair_color','染髮',120,'from',2000,3500,'過肩長髮 +500、及腰 +1500') returning *`, [S.org.id]);
  assert.equal(ok.price_type, 'from');
});

test('管理：刪除整個店家會連帶刪除成員；但不能單獨移除唯一的老闆', async () => {
  const db = await freshDb('bp_test_admin');
  try {
    const S = await seedSoloStylist(db, { name: 'Del' });
    await expectError(db.sql(`delete from memberships where id = $1`, [S.membership.id]), 'ORG_NEEDS_OWNER');
    await db.sql(`delete from bookings where org_id = $1`, [S.org.id]);
    await db.sql(`delete from organizations where id = $1`, [S.org.id]);
    const [{ n }] = await db.sql(`select count(*)::int n from memberships where org_id = $1`, [S.org.id]);
    assert.equal(n, 0);
  } finally { await db.close(); }
});
