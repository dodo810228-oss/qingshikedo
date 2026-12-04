import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../components/Icon';
import { Button } from '../components/ui';
import { notice } from '../lib/confirm';
import { C, T } from '../theme';

const ROLES: { key: 'solo' | 'salon' | 'stylist'; icon: IconName; title: string; body: string }[] = [
  { key: 'solo', icon: 'person', title: '獨立設計師', body: '個人工作室、租椅、自由接案。自己接單、自己管行程。' },
  { key: 'salon', icon: 'store', title: '店家老闆／管理者', body: '有實體店面，可以邀請設計師加入、管理排班與多家分店。' },
  { key: 'stylist', icon: 'scissors', title: '店內設計師', body: '在店裡工作。輸入店家給你的邀請碼，建立自己的作品頁。' },
];

export default function BecomeProvider() {
  const router = useRouter();
  const [role, setRole] = useState<(typeof ROLES)[number]['key']>('solo');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={s.top}>
        <Pressable onPress={() => router.back()} accessibilityLabel="關閉" hitSlop={10}><Icon name="x" /></Pressable>
        <Text style={{ fontSize: 15, color: C.ink2, fontWeight: '500' }}>1 / 6</Text>
        <View style={{ width: 22 }} />
      </View>
      <View style={s.prog}>{Array.from({ length: 6 }).map((_, i) => <View key={i} style={[s.bar, i === 0 && { backgroundColor: C.clay }]} />)}</View>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={{ paddingHorizontal: 20, marginTop: 22 }}>
          <Text style={[T.h1, { fontSize: 26 }]}>你是哪一種業者？</Text>
          <Text style={[T.sub, { fontSize: 14, marginTop: 6 }]}>之後還能再新增其他身分</Text>
        </View>
        {ROLES.map((r) => {
          const on = role === r.key;
          return (
            <Pressable key={r.key} testID={`role-${r.key}`} onPress={() => setRole(r.key)} accessibilityRole="radio" accessibilityState={{ checked: on }}
              style={[s.role, on && { borderColor: C.clay, backgroundColor: '#FFFBF8' }]}>
              <View style={[s.ic, on && { backgroundColor: C.claySoft }]}><Icon name={r.icon} color={on ? C.clay : C.ink} /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16.5, fontWeight: '700', color: C.ink }}>{r.title}</Text>
                <Text style={{ fontSize: 13, color: C.ink2, marginTop: 4, lineHeight: 20 }}>{r.body}</Text>
              </View>
              <View style={[s.radio, on && { borderWidth: 7, borderColor: C.clay }]} />
            </Pressable>
          );
        })}
        <View style={{ paddingHorizontal: 24, marginTop: 18, flexDirection: 'row', gap: 8 }}>
          <Icon name="clock" size={16} color={C.ink2} />
          <Text style={[T.note, { flex: 1 }]}>完成設定大約 8 分鐘。審核通過前，你的頁面不會公開。</Text>
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingBottom: 12 }}>
        <Button testID="role-continue" title="繼續" onPress={() => notice('下一步', '「基本資料、地址、服務、班表」會在下一段完成。')} />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  top: { height: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  prog: { flexDirection: 'row', gap: 4, paddingHorizontal: 20, marginTop: 6 },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: C.line },
  role: { marginHorizontal: 20, marginTop: 12, padding: 18, borderRadius: 18, backgroundColor: C.surface, borderWidth: 1.5, borderColor: C.line, flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  ic: { width: 46, height: 46, borderRadius: 14, backgroundColor: C.sunken, alignItems: 'center', justifyContent: 'center' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.line },
});
