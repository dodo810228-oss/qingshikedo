import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, seedSoloStylist, taipei, expectError, uuid } from './helpers.js';

let db, S;
before(async () => { db = await freshDb('bp_test_booking'); S = await seedSoloStylist(db); });
after(async () => { await db?.close(); });

const book = (uid, startsAt, extra = {}) => db.rpc(uid, 'create_booking', [
  extra.req || uuid(), S.membership.id, S.location.id, extra.service || S.service.id, startsAt,
  extra.attribution || 'marketplace', null, []]);

test('業者申請後自動產生班表，審核通過後公開可見', async () => {
  const [{ n }] = await db.sql(`select count(*)::int n from shifts where membership_id = $1`, [S.membership.id]);
  assert.ok(n >= 55, `應產生約 60 天班表，實際 ${n}`);
  const pub = await db.as(null, `select * from public_providers where membership_id = $1`, [S.membership.id]);
  assert.equal(pub.length, 1);
});

test('空檔查詢：只回傳班表內、對齊 15 分鐘的時段', async () => {
  const from = await taipei(db, 1, '00:00'), to = await taipei(db, 2, '00:00');
  const slots = await db.rpc(null, 'get_available_slots', [S.membership.id, S.location.id, S.service.id, from, to]);
  assert.equal(slots[0].slot_start.toISOString(), (await taipei(db, 1, '11:00')).toISOString());
  assert.equal(slots.at(-1).slot_start.toISOString(), (await taipei(db, 1, '19:00')).toISOString());
  assert.equal(slots.length, 33); // 11:00..19:00 每 15 分鐘
  assert.equal(slots[0].mode, 'instant');
});

test('即時預約成功，同一時段第二人被拒（SLOT_TAKEN）', async () => {
  const a = await db.newUser('a'), b = await db.newUser('b');
  const t = await taipei(db, 1, '14:00');
  const [bk] = await book(a, t);
  assert.equal(bk.status, 'confirmed');
  await expectError(book(b, t), 'SLOT_TAKEN');
  // 部分重疊也不行
  await expectError(book(b, await taipei(db, 1, '14:30')), 'SLOT_TAKEN');
  // 預約後該時段從空檔消失
  const slots = await db.rpc(null, 'get_available_slots', [S.membership.id, S.location.id, S.service.id, await taipei(db, 1, '13:00'), await taipei(db, 1, '16:00')]);
  const times = slots.map(s => s.slot_start.toISOString());
  assert.ok(!times.includes(t.toISOString()));
  assert.ok(!times.includes((await taipei(db, 1, '13:15')).toISOString()), '13:15 開始 60 分鐘會撞到 14:00');
  assert.ok(times.includes((await taipei(db, 1, '13:00')).toISOString()));
  assert.ok(times.includes((await taipei(db, 1, '15:00')).toISOString()));
});

test('壓力測試：50 人同時搶同一時段，恰好 1 人成功', async () => {
  const users = await Promise.all(Array.from({ length: 50 }, (_, i) => db.newUser('race' + i)));
  const t = await taipei(db, 2, '15:00');
  const results = await Promise.allSettled(users.map(u => book(u, t)));
  const ok = results.filter(r => r.status === 'fulfilled');
  const taken = results.filter(r => r.status === 'rejected' && /SLOT_TAKEN/.test(r.reason.message));
  assert.equal(ok.length, 1, '只能有 1 筆成功');
  assert.equal(taken.length, 49, '其餘 49 筆都必須是 SLOT_TAKEN：' + results.filter(r => r.status === 'rejected' && !/SLOT_TAKEN/.test(r.reason.message)).map(r => r.reason.message).join('; '));
  const [{ n }] = await db.sql(`select count(*)::int n from booking_allocations a join bookings b on b.id = a.booking_id
     where a.is_blocking and b.starts_at = $1 and b.provider_profile_id = $2`, [t, S.membership.provider_profile_id]);
  assert.equal(n, 1);
});

test('冪等：同一個請求重送只會建立一筆', async () => {
  const u = await db.newUser('idem');
  const req = uuid(), t = await taipei(db, 3, '11:00');
  const [a] = await book(u, t, { req });
  const [b] = await book(u, t, { req });
  assert.equal(a.id, b.id);
  const other = await db.newUser('idem2');
  await expectError(book(other, t, { req }), 'FORBIDDEN');
});

test('不能預約班表外、未對齊、太快或自己', async () => {
  const u = await db.newUser('x');
  await expectError(book(u, await taipei(db, 1, '20:30')), 'SLOT_UNAVAILABLE');
  await expectError(book(u, await taipei(db, 1, '19:30')), 'SLOT_UNAVAILABLE'); // 結束時間超過 20:00
  await expectError(book(u, await taipei(db, 1, '16:07')), 'SLOT_UNAVAILABLE');
  await expectError(book(u, await taipei(db, -1, '12:00')), 'SLOT_UNAVAILABLE');
  await expectError(book(S.owner, await taipei(db, 4, '12:00')), 'SELF_BOOKING');
  await expectError(book(null, await taipei(db, 4, '12:00')), 'permission denied'); // 未登入連呼叫都不行
});

test('休假時段（time_block）不可預約，且不顯示在空檔', async () => {
  const from = await taipei(db, 5, '12:00'), to = await taipei(db, 5, '15:00');
  await db.rpc(S.owner, 'add_time_block', [from, to, 'personal', '牙醫']);
  const u = await db.newUser('tb');
  await expectError(book(u, await taipei(db, 5, '13:00')), 'SLOT_UNAVAILABLE');
  const slots = await db.rpc(null, 'get_available_slots', [S.membership.id, S.location.id, S.service.id, await taipei(db, 5, '11:00'), await taipei(db, 5, '16:00')]);
  assert.deepEqual(slots.map(s => s.slot_start.toISOString()),
    (await Promise.all(['11:00', '15:00', '15:15', '15:30', '15:45'].map(h => taipei(db, 5, h)))).map(d => d.toISOString()),
    '11:15 起的 60 分鐘會撞到 12:00 的休假，所以 11:00 之後直接跳到 15:00');
});

test('線下客人登記會占位，平台預約無法撞單', async () => {
  const t = await taipei(db, 6, '16:00');
  const [w] = await db.rpc(S.owner, 'create_walk_in', [uuid(), S.membership.id, S.location.id, S.service.id, t, '王小姐', '0912000000', 'line']);
  assert.equal(w.status, 'confirmed');
  assert.equal(w.attribution, 'merchant_entry');
  assert.equal(Number(w.platform_fee_amount), 0);
  const u = await db.newUser('wk');
  await expectError(book(u, t), 'SLOT_TAKEN');
});

test('成交費：平台新客收 20%（上限 500），熟客 0%，專屬連結 0%', async () => {
  const u = await db.newUser('fee');
  const [b1] = await book(u, await taipei(db, 7, '11:00'));
  assert.equal(b1.is_new_client, true);
  assert.equal(b1.platform_fee_bps, 2000);
  assert.equal(Number(b1.platform_fee_amount), 240);
  assert.equal(b1.platform_fee_waived, true, '種子期內免收');
  const [b2] = await book(u, await taipei(db, 8, '11:00'));
  assert.equal(b2.is_new_client, false, '第二次預約同一店家 = 熟客');
  assert.equal(Number(b2.platform_fee_amount), 0);
  const v = await db.newUser('linkuser');
  const [b3] = await book(v, await taipei(db, 9, '11:00'), { attribution: 'merchant_link' });
  assert.equal(Number(b3.platform_fee_amount), 0);
  const [b4] = await book(v, await taipei(db, 10, '11:00'));
  assert.equal(Number(b4.platform_fee_amount), 0, '從專屬連結來的客人，之後在 App 內預約也是熟客');
  // 高單價：NT$4,000 × 20% = 800 → 上限 500
  const [big] = await db.as(S.owner, `insert into services(org_id, category_code, name, duration_min, price_min) values ($1,'nail_gel_solid','高階凝膠',60,4000) returning *`, [S.org.id]);
  await db.as(S.owner, `insert into staff_services(membership_id, service_id) values ($1, $2)`, [S.membership.id, big.id]);
  const w = await db.newUser('bigspender');
  const [b5] = await book(w, await taipei(db, 14, '11:00'), { service: big.id });
  assert.equal(Number(b5.platform_fee_amount), 500, '單筆上限 NT$500');
});

test('消費者取消：依政策計算退款比例並釋放時段', async () => {
  const u = await db.newUser('cancel'), w = await db.newUser('cancel2');
  const t = await taipei(db, 11, '12:00');
  const [b] = await book(u, t);
  const [c] = await db.rpc(u, 'cancel_booking', [b.id, '臨時有事']);
  assert.equal(c.status, 'cancelled_by_consumer');
  assert.equal(c.refund_pct, 100, '24 小時前取消全額退');
  const [again] = await book(w, t);
  assert.equal(again.status, 'confirmed', '取消後時段可再被預約');
  await expectError(db.rpc(u, 'cancel_booking', [again.id, 'x']), 'FORBIDDEN');
});

test('完整流程：報到 → 完成 → 評價 → 平均分數更新；不能重複評價', async () => {
  const u = await db.newUser('review');
  const t = await taipei(db, 12, '12:00');
  const [b] = await book(u, t);
  await db.rpc(S.owner, 'check_in_booking', [b.id]);
  const [done] = await db.rpc(S.owner, 'complete_booking', [b.id]);
  assert.equal(done.status, 'completed');
  await db.rpc(u, 'create_review', [b.id, 5, ['準時', '細心'], '很滿意', [], false]);
  const [pp] = await db.sql(`select rating_avg, rating_count, completed_count from provider_profiles where id = $1`, [S.membership.provider_profile_id]);
  assert.equal(Number(pp.rating_avg), 5);
  assert.equal(pp.rating_count, 1);
  assert.equal(pp.completed_count, 1);
  await expectError(db.rpc(u, 'create_review', [b.id, 4, [], null, [], false]), 'already_reviewed');
  const other = await db.newUser('notmine');
  await expectError(db.rpc(other, 'create_review', [b.id, 1, [], 'fake', [], false]), 'FORBIDDEN');
  const events = await db.as(u, `select to_status from booking_events where booking_id = $1 order by id`, [b.id]);
  assert.deepEqual(events.map(e => e.to_status), ['confirmed', 'checked_in', 'completed']);
});

test('權限：別人看不到我的預約；陌生人不能接單或取消別人的預約', async () => {
  const u = await db.newUser('priv'), stranger = await db.newUser('stranger');
  const [b] = await book(u, await taipei(db, 13, '12:00'));
  assert.equal((await db.as(stranger, `select * from bookings where id = $1`, [b.id])).length, 0);
  assert.equal((await db.as(u, `select * from bookings where id = $1`, [b.id])).length, 1);
  assert.equal((await db.as(S.owner, `select * from bookings where id = $1`, [b.id])).length, 1);
  await expectError(db.rpc(stranger, 'cancel_booking', [b.id, 'x']), 'FORBIDDEN');
  await expectError(db.rpc(stranger, 'check_in_booking', [b.id]), 'FORBIDDEN');
  // 不能直接寫入預約表（必須經過 RPC）
  await expectError(db.as(u, `update bookings set price = 1 where id = $1`, [b.id]), 'permission denied');
  await expectError(db.as(u, `insert into booking_allocations(booking_id, provider_profile_id, period) values ($1, $2, tstzrange(now(), now() + interval '1h'))`,
    [b.id, S.membership.provider_profile_id]), 'permission denied');
  // 內部函式不可直接呼叫
  await expectError(db.as(u, `select public._transition($1, 'completed', 'consumer')`, [b.id]), 'permission denied');
  // 通知佇列不可讀
  await expectError(db.as(u, `select * from notification_outbox`), 'permission denied');
});
