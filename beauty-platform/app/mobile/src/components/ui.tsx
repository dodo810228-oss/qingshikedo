import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C, R, T, shadow } from '../theme';
import { Icon, type IconName } from './Icon';

export function Screen({ children, scroll = true, style }: { children: ReactNode; scroll?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <SafeAreaView edges={['top']} style={[s.screen, style]}>
      {scroll ? <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>{children}</ScrollView> : children}
    </SafeAreaView>
  );
}

type BtnProps = { title: string; onPress?: () => void; variant?: 'primary' | 'dark' | 'ghost'; icon?: ReactNode; loading?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>; testID?: string };
export function Button({ title, onPress, variant = 'primary', icon, loading, disabled, style, testID }: BtnProps) {
  const bg = variant === 'primary' ? C.clay : variant === 'dark' ? C.ink : C.surface;
  const fg = variant === 'ghost' ? C.ink : '#fff';
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ disabled: !!(disabled || loading) }}
      onPress={onPress} disabled={disabled || loading}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        variant === 'ghost' && { borderWidth: 1, borderColor: C.line }, style]}>
      {loading ? <ActivityIndicator color={fg} /> : <>{icon}<Text style={[s.btnText, { color: fg }]}>{title}</Text></>}
    </Pressable>
  );
}

export function Chip({ label, on, onPress, icon }: { label?: string; on?: boolean; onPress?: () => void; icon?: ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }}
      style={[s.chip, on && { backgroundColor: C.ink, borderColor: C.ink }]}>
      {icon}{label ? <Text style={[s.chipText, on && { color: '#fff' }]}>{label}</Text> : null}
    </Pressable>
  );
}

export function IconButton({ name, onPress, label }: { name: IconName; onPress?: () => void; label: string }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} accessibilityRole="button" style={[s.iconBtn, shadow]} hitSlop={4}>
      <Icon name={name} />
    </Pressable>
  );
}

export function Row({ icon, label, right, onPress, danger }: { icon?: IconName; label: string; right?: string; onPress?: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.row, pressed && { backgroundColor: C.sunken }]}>
      {icon ? <Icon name={icon} color={danger ? C.clay : C.ink2} /> : null}
      <Text style={[s.rowText, danger && { color: C.clay }]}>{label}</Text>
      <View style={s.rowRight}>
        {right ? <Text style={s.rowRightText}>{right}</Text> : null}
        <Icon name="right" size={16} color={C.ink3} />
      </View>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, shadow, style]}>{children}</View>;
}

export function Divider() { return <View style={{ height: 1, backgroundColor: C.line, marginLeft: 52 }} />; }

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: ReactNode }) {
  return (
    <View style={s.empty}>
      <View style={s.emptyIc}><Icon name={icon} size={28} color={C.clay} /></View>
      <Text style={[T.h2, { fontSize: 17, textAlign: 'center' }]}>{title}</Text>
      <Text style={[T.sub, { textAlign: 'center', marginTop: 6, lineHeight: 20 }]}>{body}</Text>
      {action ? <View style={{ marginTop: 18, alignSelf: 'stretch' }}>{action}</View> : null}
    </View>
  );
}

export function Pill({ label, tone = 'reg' }: { label: string; tone?: 'new' | 'reg' | 'warn' | 'ok' }) {
  const map = { new: [C.claySoft, C.clay], reg: [C.sunken, C.ink2], warn: [C.amberSoft, C.amber], ok: [C.sageSoft, C.sage] } as const;
  const [bg, fg] = map[tone];
  return <View style={[s.pill, { backgroundColor: bg }]}><Text style={[s.pillText, { color: fg }]}>{label}</Text></View>;
}

export function Segmented({ items, value, onChange }: { items: string[]; value: number; onChange: (i: number) => void }) {
  return (
    <View style={s.seg}>
      {items.map((t, i) => (
        <Pressable key={t} onPress={() => onChange(i)} accessibilityRole="tab" accessibilityState={{ selected: i === value }}
          style={[s.segItem, i === value && s.segOn]}>
          <Text style={[s.segText, i === value && { color: C.ink }]}>{t}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  btn: { height: 52, borderRadius: R.md, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  btnText: { fontSize: 16, fontWeight: '700' },
  chip: { height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipText: { fontSize: 14, fontWeight: '500', color: C.ink },
  iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 15, paddingHorizontal: 16, minHeight: 52 },
  rowText: { fontSize: 15, color: C.ink, flex: 1 },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowRightText: { fontSize: 13, color: C.ink3 },
  card: { backgroundColor: C.surface, borderRadius: 16, overflow: 'hidden' },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingVertical: 36 },
  emptyIc: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.claySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  pill: { height: 22, paddingHorizontal: 8, borderRadius: 6, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  pillText: { fontSize: 11, fontWeight: '600' },
  seg: { flexDirection: 'row', backgroundColor: C.sunken, borderRadius: 12, padding: 3, marginHorizontal: 20, marginTop: 14 },
  segItem: { flex: 1, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: C.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segText: { fontSize: 14, fontWeight: '600', color: C.ink2 },
});
