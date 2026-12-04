import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../../components/Icon';
import { Button } from '../../components/ui';
import { isValidEmail } from '../../lib/mode';
import { supabase } from '../../lib/supabase';
import { C, T } from '../../theme';

export default function EmailSignIn() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function send() {
    const addr = email.trim().toLowerCase();
    if (!isValidEmail(addr)) { setError('Email 格式不正確'); return; }
    setBusy(true); setError(null);
    const { error: e } = await supabase.auth.signInWithOtp({
      email: addr,
      options: { emailRedirectTo: Linking.createURL('auth-callback'), shouldCreateUser: true },
    });
    setBusy(false);
    if (e) {
      setError(/rate limit|security purposes/i.test(e.message) ? '寄信太頻繁了，請過幾分鐘再試' : '寄送失敗，請確認 Email 後再試一次');
      return;
    }
    setSentTo(addr); setCooldown(60);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.top}>
          <Pressable onPress={() => router.back()} accessibilityLabel="返回" hitSlop={10}><Icon name="back" /></Pressable>
        </View>
        <View style={{ paddingHorizontal: 24, flex: 1 }}>
          {sentTo ? (
            <>
              <View style={s.mailIc}><Icon name="check" size={28} color={C.sage} strokeWidth={2.4} /></View>
              <Text style={[T.h1, { fontSize: 26, marginTop: 18 }]}>請到信箱收信</Text>
              <Text style={[T.sub, { fontSize: 15, lineHeight: 24, marginTop: 8 }]}>
                登入連結已寄到 <Text style={{ color: C.ink, fontWeight: '600' }}>{sentTo}</Text>{'\n'}請在<Text style={{ color: C.ink, fontWeight: '600' }}>這支手機</Text>上點信裡的連結，就會自動登入。
              </Text>
              <Text style={[T.note, { marginTop: 16 }]}>沒收到？請看一下垃圾郵件匣。連結 15 分鐘內有效。</Text>
              <View style={{ marginTop: 28, gap: 10 }}>
                <Button title={cooldown > 0 ? `重新寄送（${cooldown} 秒）` : '重新寄送'} variant="ghost" disabled={cooldown > 0} loading={busy} onPress={send} />
                <Button title="換一個 Email" variant="ghost" onPress={() => { setSentTo(null); setError(null); }} />
              </View>
            </>
          ) : (
            <>
              <Text style={[T.h1, { fontSize: 26, marginTop: 8 }]}>用 Email 登入</Text>
              <Text style={[T.sub, { fontSize: 15, marginTop: 8 }]}>第一次使用會自動建立帳號，不用設定密碼。</Text>
              <TextInput
                testID="email-input" value={email} onChangeText={(t) => { setEmail(t); setError(null); }}
                placeholder="you@example.com" placeholderTextColor={C.ink3} keyboardType="email-address"
                autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress"
                returnKeyType="send" onSubmitEditing={send} autoFocus
                style={[s.input, error && { borderColor: C.clay }]} accessibilityLabel="Email"
              />
              {error ? <Text style={s.err}>{error}</Text> : null}
              <Button testID="send" title="寄送登入連結" onPress={send} loading={busy} disabled={!email.trim()} style={{ marginTop: 20 }} />
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  top: { height: 44, justifyContent: 'center', paddingHorizontal: 16 },
  input: { marginTop: 24, height: 54, borderRadius: 14, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.surface, paddingHorizontal: 16, fontSize: 17, color: C.ink },
  err: { color: C.clay, fontSize: 13, marginTop: 8 },
  mailIc: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.sageSoft, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
});
