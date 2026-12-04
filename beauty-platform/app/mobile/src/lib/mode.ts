// 消費者／業者模式的判斷規則（純函式，方便測試）
export type Mode = 'consumer' | 'provider';

export type MembershipLite = { id: string; status: string; role: string };

export function activeMemberships<T extends MembershipLite>(ms: T[]): T[] {
  return ms.filter((m) => m.status === 'active');
}

/** 上次停在業者模式、而且仍有有效的業者身分，才回到業者模式；否則一律消費者模式。 */
export function resolveMode(lastActive: string | null | undefined, ms: MembershipLite[]): Mode {
  return lastActive === 'provider' && activeMemberships(ms).length > 0 ? 'provider' : 'consumer';
}

/** 依台灣時間回傳招呼語 */
export function greeting(d: Date = new Date()): string {
  const h = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Taipei' }).format(d)) % 24;
  if (h < 5) return '晚安';
  if (h < 11) return '早安';
  if (h < 18) return '午安';
  return '晚上好';
}

export function isValidEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());
}
