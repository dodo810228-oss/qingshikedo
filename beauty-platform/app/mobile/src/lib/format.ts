// 顯示用格式（台灣時間）
const TZ = 'Asia/Taipei';
const W = ['日', '一', '二', '三', '四', '五', '六'];

function parts(d: Date) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(d)) o[p.type] = p.value;
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday);
  return { y: +o.year, m: +o.month, d: +o.day, hh: o.hour === '24' ? '00' : o.hour, mm: o.minute, wd };
}

export function money(n: number | string | null | undefined): string {
  return '$' + Number(n ?? 0).toLocaleString('en-US');
}

export function dayKey(d: Date) { const p = parts(d); return p.y * 10000 + p.m * 100 + p.d; }

/** 今天 15:30／明天 14:00／12/11（四）19:00 */
export function whenLabel(iso: string | Date, now: Date = new Date()): string {
  const d = new Date(iso); const p = parts(d);
  const diff = Math.round((Date.UTC(p.y, p.m - 1, p.d) - (() => { const n = parts(now); return Date.UTC(n.y, n.m - 1, n.d); })()) / 86400000);
  const t = `${p.hh}:${p.mm}`;
  if (diff === 0) return `今天 ${t}`;
  if (diff === 1) return `明天 ${t}`;
  return `${p.m}/${p.d}（${W[p.wd]}）${t}`;
}

export function dateTitle(d: Date = new Date()): string {
  const p = parts(d); return `${p.m}月${p.d}日 星期${W[p.wd]}`;
}

export function timeOnly(iso: string | Date) { const p = parts(new Date(iso)); return `${p.hh}:${p.mm}`; }

/** 台灣某天 00:00 的 Date（offset 天） */
export function taipeiDayStart(offset = 0, now: Date = new Date()): Date {
  const p = parts(now);
  return new Date(Date.UTC(p.y, p.m - 1, p.d + offset) - 8 * 3600_000);
}

export const BOOKING_STATUS: Record<string, { label: string; tone: 'new' | 'reg' | 'warn' | 'ok' }> = {
  held: { label: '保留中', tone: 'warn' }, requested: { label: '等待確認', tone: 'warn' },
  awaiting_payment: { label: '待付訂金', tone: 'warn' }, confirmed: { label: '已確認', tone: 'ok' },
  checked_in: { label: '服務中', tone: 'ok' }, completed: { label: '已完成', tone: 'reg' },
  cancelled_by_consumer: { label: '已取消', tone: 'reg' }, cancelled_by_provider: { label: '店家取消', tone: 'reg' },
  declined: { label: '未接受', tone: 'reg' }, expired: { label: '已逾時', tone: 'reg' }, no_show: { label: '未到', tone: 'reg' },
};
export const UPCOMING = ['held', 'requested', 'awaiting_payment', 'confirmed', 'checked_in'];
