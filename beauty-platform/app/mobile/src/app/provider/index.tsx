import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../../components/Icon';
import { ModeChip } from '../../components/ModeChip';
import { Card, EmptyState, IconButton, Pill } from '../../components/ui';
import { notice } from '../../lib/confirm';
import { BOOKING_STATUS, dateTitle, money, taipeiDayStart, timeOnly, whenLabel } from '../../lib/format';
import { greeting } from '../../lib/mode';
import { useSession } from '../../lib/session';
import { friendlyError, supabase } from '../../lib/supabase';
import { C, T, shadow } from '../../theme';

type B = { id: string; status: string; starts_at: string; ends_at: string; service_name_snapshot: string; price: number;
  is_new_client: boolean | null; walk_in_name: string | null; request_expires_at: string | null; consumer_note: string | null;
  users: { display_name: string } | null };

const REVIEW: Record<string, { tone: 'warn' | 'reg' | 'new'; text: string }> = {
  draft: { tone: 'warn', text: '還差幾步就能開始接單：設定服務、班表後送出審核。' },
  pending: { tone: 'reg', text: '資料審核中，通過前你的頁面不會公開，通常 1–2 個工作天。' },
  rejected: { tone: 'new', text: '審核未通過，請到「更多 → 店家資料」查看原因並修改。' },
};

export default function ProviderToday() {
  const { activeMembership } = useSession();
  const [today, setToday] = useState<B[] | null>(null);
  const [requests, setRequests] = useState<B[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(0);
  const mid = activeMembership?.id;

  const load = useCallback(async () => {
    if (!mid) return;
    const cols = 'id, status, starts_at, ends_at, service_name_snapshot, price, is_new_client, walk_in_name, request_expires_at, consumer_note, users:consumer_user_id(display_name)';
    const [t, r] = await Promise.all([
      supabase.from('bookings').select(cols).eq('provider_membership_id', mid)
        .gte('starts_at', taipeiDayStart(0).toISOString()).lt('starts_at', taipeiDayStart(1).toISOString())
        .in('status', ['confirmed', 'checked_in', 'completed', 'awaiting_payment']).order('starts_at'),
      supabase.from('bookings').select(cols).eq('provider_membership_id', mid).eq('status', 'requested').order('request_expires_at'),
    ]);
    setNowMs(Date.now()); setToday((t.data as unknown as B[]) ?? []); setRequests((r.data as unknown as B[]) ?? []);
  }, [mid]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function respond(id: string, accept: boolean) {
    setBusy(id);
    const { error } = await supabase.rpc('provider_respond', { p_booking: id, p_accept: accept, p_reason: null });
    setBusy(null);
    if (error) notice('沒有成功', friendlyError(error));
    load();
  }

  const name = activeMembership?.provider_profiles?.public_name ?? activeMembership?.organizations?.name ?? '';
  const revenue = (today ?? []).reduce((a, b) => a + Number(b.price), 0);
  const next = (today ?? []).find((b) => new Date(b.ends_at).getTime() > nowMs && b.status !== 'completed');
  const review = REVIEW[activeMembership?.organizations?.verification_status ?? ''];
  const who = (b: B) => b.users?.display_name || b.walk_in_name || '客人';

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 110 }} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <View style={s.top}><ModeChip /><IconButton name="bell" label="通知" /></View>
        <View style={{ paddingHorizontal: 20, marginTop: 14 }}>
          <Text style={T.eyebrow}>{dateTitle()}</Text>
          <Text style={[T.h1, { marginTop: 4 }]}>{greeting()}，{name}</Text>
        </View>

        {review ? (
          <View style={[s.banner, review.tone === 'warn' && { backgroundColor: C.amberSoft }]}>
            <Icon name={review.tone === 'warn' ? 'sparkle' : 'clock'} size={18} color={review.tone === 'warn' ? C.amber : C.ink2} />
            <Text style={[T.sub, { flex: 1, color: review.tone === 'warn' ? C.amber : C.ink2, lineHeight: 19 }]}>{review.text}</Text>
          </View>
        ) : null}

        <View style={[s.kpi, shadow]}>
          <View style={s.k}><Text style={s.kl}>今日營收</Text><Text style={s.kv}>{money(revenue)}</Text></View>
          <View style={s.k}><Text style={s.kl}>客人</Text><Text style={s.kv}>{today?.length ?? '–'}</Text></View>
          <View style={s.k}><Text style={s.kl}>待確認</Text><Text style={[s.kv, requests.length > 0 && { color: C.amber }]}>{requests.length}</Text></View>
        </View>

        {today === null ? <ActivityIndicator color={C.clay} style={{ marginTop: 30 }} /> : (
          <>
            {next ? (
              <Card style={s.block}>
                <View style={s.rowB}><Text style={s.lab}>下一位 · {timeOnly(next.starts_at)}</Text>
                  <Pill label={next.is_new_client ? '平台新客' : '熟客'} tone={next.is_new_client ? 'new' : 'reg'} /></View>
                <Text style={s.who}>{who(next)}</Text>
                <Text style={T.sub}>{timeOnly(next.starts_at)}–{timeOnly(next.ends_at)} · {next.service_name_snapshot} · {money(next.price)}</Text>
              </Card>
            ) : null}

            {requests.map((r) => (
              <View key={r.id} style={[s.block, s.req]}>
                <View style={s.rowB}><Text style={[s.lab, { color: C.ink, fontWeight: '700' }]}>待確認</Text>
                  {r.request_expires_at ? <Pill label={`${timeOnly(r.request_expires_at)} 前回覆`} tone="warn" /> : null}</View>
                <Text style={s.who}>{who(r)} · {r.service_name_snapshot}</Text>
                <Text style={T.sub}>{whenLabel(r.starts_at)} · {money(r.price)}{r.consumer_note ? ` · 「${r.consumer_note}」` : ''}</Text>
                <View style={s.acts}>
                  <Pressable style={[s.act, { flex: 1 }]} onPress={() => respond(r.id, false)} disabled={busy === r.id}><Text style={s.actT}>婉拒</Text></Pressable>
                  <Pressable style={[s.act, { flex: 1.6, backgroundColor: C.ink, borderColor: C.ink }]} onPress={() => respond(r.id, true)} disabled={busy === r.id}>
                    {busy === r.id ? <ActivityIndicator color="#fff" /> : <Text style={[s.actT, { color: '#fff' }]}>接受</Text>}
                  </Pressable>
                </View>
              </View>
            ))}

            <View style={{ paddingHorizontal: 20, marginTop: 22 }}><Text style={[T.h2, { fontSize: 17 }]}>今日行程</Text></View>
            {today.length === 0 ? (
              <EmptyState icon="cal" title="今天還沒有預約" body="釋出空檔後，附近的客人就能在 App 上找到你。" />
            ) : (
              <Card style={{ marginHorizontal: 20, marginTop: 12 }}>
                {today.map((b, i) => (
                  <View key={b.id} style={[s.tl, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}>
                    <Text style={s.tm}>{timeOnly(b.starts_at)}</Text>
                    <View style={[s.bar, { backgroundColor: b.is_new_client ? C.clay : C.sage }]} />
                    <View style={{ flex: 1 }}><Text style={{ fontSize: 15, fontWeight: '600', color: C.ink }}>{who(b)}</Text>
                      <Text style={T.sub}>{b.service_name_snapshot}</Text></View>
                    <Pill label={BOOKING_STATUS[b.status]?.label ?? b.status} tone={BOOKING_STATUS[b.status]?.tone} />
                  </View>
                ))}
              </Card>
            )}
          </>
        )}
      </ScrollView>
      <Pressable style={[s.fab, shadow]} onPress={() => notice('釋出空檔', '下一段會完成：選時段 → 一鍵放上平台。')} accessibilityRole="button">
        <Icon name="plus" color="#fff" /><Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>釋出空檔</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  top: { paddingHorizontal: 20, marginTop: 6, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  banner: { marginHorizontal: 20, marginTop: 14, padding: 14, borderRadius: 14, backgroundColor: C.sunken, flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  kpi: { marginHorizontal: 20, marginTop: 16, backgroundColor: C.surface, borderRadius: 16, flexDirection: 'row', paddingVertical: 16 },
  k: { flex: 1, alignItems: 'center' },
  kl: { fontSize: 12, color: C.ink2 },
  kv: { fontSize: 22, fontWeight: '700', color: C.ink, marginTop: 4, fontVariant: ['tabular-nums'] },
  block: { marginHorizontal: 20, marginTop: 12, padding: 16 },
  req: { borderRadius: 16, borderWidth: 1.5, borderColor: '#F1D9A6', backgroundColor: '#FFFCF5' },
  rowB: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  lab: { fontSize: 13, color: C.ink2, fontWeight: '600' },
  who: { fontSize: 16, fontWeight: '700', color: C.ink, marginTop: 10, marginBottom: 3 },
  acts: { flexDirection: 'row', gap: 8, marginTop: 14 },
  act: { height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  actT: { fontSize: 15, fontWeight: '600', color: C.ink },
  tl: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  tm: { width: 44, fontSize: 14, fontWeight: '600', color: C.ink, fontVariant: ['tabular-nums'] },
  bar: { width: 3, height: 34, borderRadius: 2 },
  fab: { position: 'absolute', right: 20, bottom: 20, height: 52, paddingHorizontal: 20, borderRadius: 26, backgroundColor: C.clay, flexDirection: 'row', alignItems: 'center', gap: 6 },
});
