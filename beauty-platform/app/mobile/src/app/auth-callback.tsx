import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Button } from '../components/ui';
import { supabase } from '../lib/supabase';
import { C, T } from '../theme';

// 點 Email 裡的登入連結後回到這裡：用網址上的 code 換成登入狀態
export default function AuthCallback() {
  const { code, error_description } = useLocalSearchParams<{ code?: string; error_description?: string }>();
  const router = useRouter();
  const [exchangeFailed, setExchangeFailed] = useState<string | null>(null);
  const failed = error_description ? '連結已失效或已使用過' : !code ? '連結不完整' : exchangeFailed;

  useEffect(() => {
    if (!code || error_description) return;
    supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
      if (error) setExchangeFailed('連結已失效，或不是在申請登入的這支手機上打開');
      // 成功後由最外層的 Gate 自動導到首頁
    });
  }, [code, error_description]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
      {failed ? (
        <>
          <Text style={[T.h2, { textAlign: 'center' }]}>登入沒有成功</Text>
          <Text style={[T.sub, { textAlign: 'center', marginTop: 8 }]}>{failed}，請重新寄一次登入連結。</Text>
          <Button title="回登入頁" onPress={() => router.replace('/email')} style={{ marginTop: 24, alignSelf: 'stretch' }} />
        </>
      ) : <ActivityIndicator color={C.clay} />}
    </View>
  );
}
