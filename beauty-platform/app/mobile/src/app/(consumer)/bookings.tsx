import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button, Card, EmptyState, Pill, Screen, Segmented } from '../../components/ui';
import { BOOKING_STATUS, UPCOMING, money, whenLabel } from '../../lib/format';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import { C, T } from '../../theme';

type B = { id: string; status: string; starts_at: string; service_name_snapshot: string; price: number;
  organizations: { name: string } | null; provider_profiles: { public_name: string } | null };

export default function Bookings() {
  const { session } = useSession();
  const router = useRouter();
  const [tab, setTab] = useState(0);
  const [rows, setRows] = useState<B[] | null>(null);
  const [now, setNow] = useState(0);

  useFocusEffect(useCallback(() => {
    if (!session) return;
    supabase.from('bookings')
      .select('id, status, starts_at, service_name_snapshot, price, organizations(name), provider_profiles(public_name)')
      .eq('consumer_user_id', session.user.id).order('starts_at', { ascending: false }).limit(100)
      .then(({ data }) => { setNow(Date.now()); setRows((data as unknown as B[]) ?? []); });
  }, [session]));

  const upcoming = (rows ?? []).filter((b) => UPCOMING.includes(b.status) && new Date(b.starts_at).getTime() > now - 3 * 3600_000).reverse();
  const history = (rows ?? []).filter((b) => !upcoming.includes(b));
  const list = tab === 0 ? upcoming : history;

  return (
    <Screen>
      <View style={{ paddingHorizontal: 20, marginTop: 6 }}><Text style={T.h1}>預約</Text></View>
      <Segmented items={['即將到來', '歷史紀錄']} value={tab} onChange={setTab} />
      {rows === null ? <ActivityIndicator color={C.clay} style={{ marginTop: 40 }} /> :
        list.length === 0 ? (
          tab === 0
            ? <EmptyState icon="cal" title="目前沒有預約" body="找一位今天有空的設計師吧！" action={<Button title="看看今天誰有空" onPress={() => router.navigate('/')} />} />
            : <EmptyState icon="clock" title="還沒有紀錄" body="完成的預約會出現在這裡，方便你一鍵再約。" />
        ) : (
          <View style={{ paddingHorizontal: 20, gap: 12, marginTop: 16 }}>
            {list.map((b) => {
              const st = BOOKING_STATUS[b.status] ?? { label: b.status, tone: 'reg' as const };
              return (
                <Card key={b.id} style={s.item}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.when}>{whenLabel(b.starts_at)}</Text>
                    <Text style={[T.sub, { marginTop: 3 }]} numberOfLines={1}>
                      {b.service_name_snapshot} · {b.provider_profiles?.public_name ?? b.organizations?.name} · {money(b.price)}
                    </Text>
                  </View>
                  <Pill label={st.label} tone={st.tone} />
                </Card>
              );
            })}
          </View>
        )}
    </Screen>
  );
}

const s = StyleSheet.create({
  item: { padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  when: { fontSize: 16, fontWeight: '700', color: C.ink },
});
