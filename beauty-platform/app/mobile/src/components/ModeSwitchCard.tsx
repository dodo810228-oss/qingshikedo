import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C } from '../theme';
import { Icon, type IconName } from './Icon';

export function ModeSwitchCard({ title, subtitle, onPress, icon = 'swap', testID }: { title: string; subtitle: string; onPress: () => void; icon?: IconName; testID?: string }) {
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.card, pressed && { opacity: 0.9 }]}>
      <View style={s.ic}><Icon name={icon} color="#fff" /></View>
      <View style={{ flex: 1 }}>
        <Text style={s.t}>{title}</Text>
        <Text style={s.sub} numberOfLines={1}>{subtitle}</Text>
      </View>
      <Icon name="right" color="rgba(255,255,255,0.6)" />
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: 20, marginTop: 16, borderRadius: 18, padding: 16, backgroundColor: C.ink, flexDirection: 'row', alignItems: 'center', gap: 14 },
  ic: { width: 44, height: 44, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  t: { color: '#fff', fontSize: 16, fontWeight: '700' },
  sub: { color: 'rgba(255,255,255,0.65)', fontSize: 12.5, marginTop: 2 },
});
