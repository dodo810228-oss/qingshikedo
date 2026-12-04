import * as AppleAuthentication from 'expo-apple-authentication';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Svg, Path } from 'react-native-svg';
import { Icon } from '../../components/Icon';
import { Button } from '../../components/ui';
import { friendlyError, supabase } from '../../lib/supabase';
import { C, T } from '../../theme';

const IMG = {
  a: require('../../../assets/img/1604654894610-df63bc536371.jpg'),
  b: require('../../../assets/img/1562322140-8baeececf3df.jpg'),
  c: require('../../../assets/img/1522337360788-8b13dee7a37e.jpg'),
  d: require('../../../assets/img/1610992015732-2449b76344bc.jpg'),
  e: require('../../../assets/img/1487412947147-5cebf100ffc2.jpg'),
  f: require('../../../assets/img/1634449571010-02389ed0f9b0.jpg'),
};
const COLS = [[[IMG.a, 240], [IMG.b, 200], [IMG.c, 180]], [[IMG.d, 210], [IMG.e, 220], [IMG.f, 180]], [[IMG.f, 190], [IMG.a, 230], [IMG.b, 200]]] as const;

function AppleLogo() {
  return (
    <Svg width={17} height={20} viewBox="0 0 17 20" fill="#fff">
      <Path d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8s2 .8 3.4.8c1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.7-1-2.7-4.1zM11.5 3c.7-.9 1.2-2 1.1-3.2-1 0-2.3.7-3 1.6-.7.8-1.2 2-1.1 3.1 1.1.1 2.3-.6 3-1.5z" />
    </Svg>
  );
}

export default function Welcome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'ios') AppleAuthentication.isAvailableAsync().then(setAppleAvailable).catch(() => {});
  }, []);

  async function signInWithApple() {
    try {
      setBusy(true);
      const cred = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      if (!cred.identityToken) throw new Error('no identity token');
      const { data, error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: cred.identityToken });
      if (error) throw error;
      // Apple 只在第一次登入時提供姓名
      const name = [cred.fullName?.familyName, cred.fullName?.givenName].filter(Boolean).join('');
      if (name && data.user) await supabase.from('users').update({ display_name: name }).eq('id', data.user.id);
    } catch (e: unknown) {
      if ((e as { code?: string })?.code !== 'ERR_REQUEST_CANCELED') Alert.alert('登入失敗', friendlyError(e));
    } finally { setBusy(false); }
  }

  return (
    <View style={s.root}>
      <View style={s.clip} pointerEvents="none"><View style={s.collage}>
        {COLS.map((col, i) => (
          <View key={i} style={[s.col, i === 1 && { marginTop: 40 }]}>
            {col.map(([src, h], j) => <Image key={j} source={src} style={[s.img, { height: h }]} contentFit="cover" />)}
          </View>
        ))}
      </View></View>
      <LinearGradient colors={['rgba(251,249,246,0)', C.bg]} locations={[0, 0.85]} style={s.fade} pointerEvents="none" />

      <View style={[s.bottom, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={s.brand}>BEAVIA 美途</Text>
        <Text style={[T.h1, { fontSize: 31, lineHeight: 40, marginTop: 10 }]}>看到喜歡的作品，{'\n'}就約得到。</Text>
        <Text style={[T.sub, { fontSize: 15, lineHeight: 24, marginTop: 10 }]}>新竹的美髮、美甲、美睫設計師，{'\n'}今天誰有空，一眼就知道。</Text>
        <View style={{ gap: 10, marginTop: 26 }}>
          {appleAvailable && (
            <Button testID="apple" title="使用 Apple 繼續" variant="dark" icon={<AppleLogo />} onPress={signInWithApple} loading={busy} />
          )}
          <Button testID="email" title="使用 Email 繼續" variant={appleAvailable ? 'ghost' : 'dark'}
            icon={<Icon name="chat" size={19} color={appleAvailable ? C.ink : '#fff'} />} onPress={() => router.push('/email')} />
        </View>
        <Text style={[T.note, { textAlign: 'center', marginTop: 16, fontSize: 11.5 }]}>繼續即表示同意服務條款與隱私權政策</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, overflow: 'hidden' },
  clip: { position: 'absolute', top: 0, left: 0, right: 0, height: 560, overflow: 'hidden' },
  collage: { position: 'absolute', top: -40, left: 0, right: 0, height: 640, flexDirection: 'row', gap: 6, paddingHorizontal: 6, transform: [{ rotate: '-6deg' }, { scale: 1.18 }] },
  col: { flex: 1, gap: 6 },
  img: { width: '100%', borderRadius: 14 },
  fade: { position: 'absolute', left: 0, right: 0, top: 330, height: 232 },
  bottom: { position: 'absolute', left: 24, right: 24, bottom: 0 },
  brand: { fontSize: 13, fontWeight: '700', letterSpacing: 3, color: C.clay },
});
