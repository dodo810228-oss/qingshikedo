import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '../lib/session';
import { C } from '../theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

// 依登入狀態與目前模式，把使用者導到正確的區域
function Gate() {
  const { loading, session, mode } = useSession();
  const segments = useSegments() as string[];
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    SplashScreen.hideAsync().catch(() => {});
    const top = segments[0];
    const inAuth = top === '(auth)' || top === 'auth-callback';
    if (!session) { if (!inAuth) router.replace('/welcome'); return; }
    if (inAuth) { router.replace(mode === 'provider' ? '/provider' : '/'); return; }
    if (mode === 'provider' && top === '(consumer)') router.replace('/provider');
    else if (mode === 'consumer' && top === 'provider') router.replace('/');
  }, [loading, session, mode, segments, router]);

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}>
      <Stack.Screen name="(consumer)" />
      <Stack.Screen name="provider" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="become-provider" options={{ presentation: 'modal' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        <Gate />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
