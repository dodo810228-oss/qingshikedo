import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';

const extra = (Constants.expoConfig?.extra ?? {}) as { supabaseUrl: string; supabasePublishableKey: string };

export const supabase = createClient(extra.supabaseUrl, extra.supabasePublishableKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    flowType: 'pkce',
  },
});

// App 回到前景時才自動更新登入狀態（Supabase 官方建議）
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (s) => {
    if (s === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

// 資料庫錯誤代碼 → 給使用者看的中文
const MESSAGES: Record<string, string> = {
  SLOT_TAKEN: '這個時段剛被預約走了，請選其他時間',
  SLOT_UNAVAILABLE: '這個時段已經不能預約',
  FORBIDDEN: '你沒有權限執行這個動作',
  SELF_BOOKING: '不能預約自己的服務',
  TOO_MANY_HOLDS: '你有太多筆還沒完成的預約',
};
export function friendlyError(e: unknown): string {
  const msg = String((e as { message?: string })?.message ?? e ?? '');
  for (const [code, text] of Object.entries(MESSAGES)) if (msg.includes(code)) return text;
  if (/network|fetch/i.test(msg)) return '網路連線不穩，請稍後再試';
  return '發生錯誤，請稍後再試';
}
