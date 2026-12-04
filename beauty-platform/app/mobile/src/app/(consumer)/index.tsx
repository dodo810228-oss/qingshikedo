import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../../components/Icon';
import { Chip, EmptyState, IconButton } from '../../components/ui';
import { DEFAULT_AREA, HOME_CATEGORIES } from '../../lib/categories';
import { money, taipeiDayStart, timeOnly, whenLabel } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import { C, T, shadow } from '../../theme';

type Result = {
  membership_id: string; public_name: string; org_name: string; public_area_label: string | null; distance_m: number;
  service_name: string; price: number; price_type: string; next_slot: string; next_mode: 'instant' | 'request';
  rating_avg: number | null; rating_count: number;
};

const RANGES = ['現在', '今天', '明天', '本週'] as const;
function rangeFor(i: number): [Date, Date] {
  const now = new Date();
  if (i === 0) return [now, new Date(now.getTime() + 3 * 3600_000)];
  if (i === 1) return [now, taipeiDayStart(1)];
  if (i === 2) return [taipeiDayStart(1), taipeiDayStart(2)];
  return [now, taipeiDayStart(7)];
}

export default function Today() {
  const router = useRouter();
  const [range, setRange] = useState(1);
  const [category, setCategory] = useState<string | null>(null);
  const [items, setItems] = useState<Result[] | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const fetchItems = useCallback(async () => {
    const [from, to] = rangeFor(range);
    const { data, error: e } = await supabase.rpc('search_nearby', {
      p_lat: DEFAULT_AREA.lat, p_lng: DEFAULT_AREA.lng, p_radius_m: DEFAULT_AREA.radiusM,
      p_category: category, p_from: from.toISOString(), p_to: to.toISOString(), p_limit: 20,
    });
    return { ok: !e, rows: (data as Result[]) ?? [] };
  }, [range, category]);

  const load = useCallback(async () => {
    const r = await fetchItems(); setError(!r.ok); setItems(r.rows);
  }, [fetchItems]);

  useEffect(() => {
    let cancelled = false;
    fetchItems().then((r) => { if (!cancelled) { setError(!r.ok); setItems(r.rows); } });
    return () => { cancelled = true; };
  }, [fetchItems]);

  const title = ['接下來 3 小時有空', '今天還有空', '明天有空', '本週有空'][range];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <View style={[s.pad, s.header]}>
          <View>
            <View style={s.eyebrow}><Icon name="pin" size={16} color={C.ink2} /><Text style={T.eyebrow}>{DEFAULT_AREA.label}</Text></View>
            <Text style={[T.h1, { marginTop: 6 }]}>今天想整理{'\n'}哪裡？</Text>
          </View>
          <IconButton name="bell" label="通知" />
        </View>

        <Pressable style={[s.search, shadow]} onPress={() => router.push('/explore')} accessibilityRole="search">
          <Icon name="search" />
          <Text style={{ color: C.ink3, fontSize: 15 }}>搜尋服務、設計師或風格</Text>
        </Pressable>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[s.pad, { gap: 8 }]} style={{ marginTop: 14 }}>
          {RANGES.map((r, i) => (
            <Chip key={r} label={r} on={range === i} onPress={() => setRange(i)}
              icon={i === 0 ? <Icon name="boltf" filled size={13} color={range === 0 ? '#fff' : C.sage} /> : undefined} />
          ))}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[s.pad, { gap: 14 }]} style={{ marginTop: 20 }}>
          {HOME_CATEGORIES.map((c) => {
            const on = category === c.code;
            return (
              <Pressable key={c.code} style={s.cat} onPress={() => setCategory(on ? null : c.code)} accessibilityRole="button" accessibilityState={{ selected: on }}>
                <Image source={c.img} style={[s.catImg, on && { borderWidth: 2.5, borderColor: C.clay }]} contentFit="cover" />
                <Text style={[s.catText, on && { color: C.clay, fontWeight: '700' }]}>{c.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={[s.pad, s.secH]}>
          <View>
            <Text style={T.h2}>{title}</Text>
            {items && items.length > 0 ? <Text style={[T.sub, { marginTop: 2 }]}>{items.length} 位可約</Text> : null}
          </View>
        </View>

        {items === null ? <ActivityIndicator color={C.clay} style={{ marginTop: 40 }} /> :
          error ? <EmptyState icon="help" title="暫時載入不了" body="請檢查網路後下拉重新整理" /> :
          items.length === 0 ? (
            <EmptyState icon="sparkle" title="這附近還沒有開放的空檔"
              body={'Beavia 美途剛在新竹上線，設計師正陸續加入。\n換個時間或類別看看，或下拉重新整理。'} />
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }} style={{ marginTop: 14 }}>
              {items.map((r) => (
                <View key={r.membership_id} style={s.card}>
                  <View style={s.ph}>
                    <Text style={s.phInitial}>{r.public_name.slice(0, 1)}</Text>
                    <View style={s.badge}>
                      <Icon name="boltf" filled size={12} color={r.next_mode === 'instant' ? C.sage : C.amber} />
                      <Text style={[s.badgeText, { color: r.next_mode === 'instant' ? C.sage : C.amber }]}>{r.next_mode === 'instant' ? '即時確認' : '需確認'}</Text>
                    </View>
                  </View>
                  <View style={s.metaT}>
                    <Text style={s.name} numberOfLines={1}>{r.org_name}</Text>
                    {r.rating_count > 0 ? <Text style={s.rating}>★ {Number(r.rating_avg).toFixed(1)} <Text style={{ color: C.ink3 }}>({r.rating_count})</Text></Text> : <Text style={[s.rating, { color: C.clay }]}>新加入</Text>}
                  </View>
                  <Text style={T.sub} numberOfLines={1}>{r.service_name} {money(r.price)}{r.price_type === 'from' ? ' 起' : ''} · {(r.distance_m / 1000).toFixed(1)} km</Text>
                  <View style={s.slots}><Text style={s.slot}>{range <= 1 ? timeOnly(r.next_slot) : whenLabel(r.next_slot)}</Text></View>
                </View>
              ))}
            </ScrollView>
          )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  pad: { paddingHorizontal: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 6 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  search: { marginHorizontal: 20, marginTop: 18, height: 48, borderRadius: 24, backgroundColor: C.surface, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  cat: { alignItems: 'center', gap: 7, width: 58 },
  catImg: { width: 58, height: 58, borderRadius: 29 },
  catText: { fontSize: 12.5, fontWeight: '500', color: C.ink },
  secH: { marginTop: 26, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  card: { width: 264 },
  ph: { height: 196, borderRadius: 14, backgroundColor: C.sunken, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  phInitial: { fontSize: 56, fontWeight: '700', color: C.ink3 },
  badge: { position: 'absolute', left: 10, top: 10, height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.94)', flexDirection: 'row', alignItems: 'center', gap: 3 },
  badgeText: { fontSize: 11.5, fontWeight: '600' },
  metaT: { marginTop: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  name: { fontSize: 15.5, fontWeight: '700', color: C.ink, flex: 1 },
  rating: { fontSize: 13, fontWeight: '600', color: C.ink },
  slots: { flexDirection: 'row', gap: 6, marginTop: 10 },
  slot: { paddingHorizontal: 12, height: 32, lineHeight: 32, borderRadius: 10, backgroundColor: C.sageSoft, color: C.sage, fontWeight: '600', fontSize: 14, overflow: 'hidden' },
});
