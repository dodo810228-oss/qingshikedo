// 純邏輯單元測試：node --test（Node 22 可直接載入 .ts）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveMode, greeting, isValidEmail } from '../src/lib/mode.ts';
import { whenLabel, taipeiDayStart, money, dateTitle } from '../src/lib/format.ts';

const active = [{ id: 'm1', status: 'active', role: 'owner' }];
const invited = [{ id: 'm2', status: 'invited', role: 'stylist' }];

test('模式：上次在業者模式且有有效身分 → 業者模式', () => {
  assert.equal(resolveMode('provider', active), 'provider');
});
test('模式：沒有業者身分（或只有待接受的邀請）一律消費者模式', () => {
  assert.equal(resolveMode('provider', []), 'consumer');
  assert.equal(resolveMode('provider', invited), 'consumer');
  assert.equal(resolveMode('consumer', active), 'consumer');
  assert.equal(resolveMode(null, active), 'consumer');
});
test('招呼語依台灣時間', () => {
  assert.equal(greeting(new Date('2026-12-04T00:30:00Z')), '早安');   // 08:30
  assert.equal(greeting(new Date('2026-12-04T05:00:00Z')), '午安');   // 13:00
  assert.equal(greeting(new Date('2026-12-04T12:00:00Z')), '晚上好'); // 20:00
});
test('Email 格式檢查', () => {
  assert.ok(isValidEmail('a@b.co'));
  assert.ok(isValidEmail(' Doris@Gmail.com '));
  assert.ok(!isValidEmail('abc'));
  assert.ok(!isValidEmail('a@b'));
  assert.ok(!isValidEmail('a b@c.com'));
});
test('時間顯示：今天／明天／日期（台灣時區，跨 UTC 午夜也正確）', () => {
  const now = new Date('2026-12-04T15:30:00Z'); // 台灣 12/4 23:30
  assert.equal(whenLabel('2026-12-04T15:45:00Z', now), '今天 23:45');
  assert.equal(whenLabel('2026-12-04T16:30:00Z', now), '明天 00:30');
  assert.equal(whenLabel('2026-12-11T11:00:00Z', now), '12/11（五）19:00');
});
test('台灣當日 00:00', () => {
  const now = new Date('2026-12-04T17:00:00Z'); // 台灣 12/5 01:00
  assert.equal(taipeiDayStart(0, now).toISOString(), '2026-12-04T16:00:00.000Z');
  assert.equal(taipeiDayStart(1, now).toISOString(), '2026-12-05T16:00:00.000Z');
});
test('金額與日期標題', () => {
  assert.equal(money(6800), '$6,800');
  assert.equal(money('1200'), '$1,200');
  assert.equal(dateTitle(new Date('2026-12-04T04:00:00Z')), '12月4日 星期五');
});
