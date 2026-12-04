import { Pressable, StyleSheet, Text } from 'react-native';
import { useSession } from '../lib/session';
import { C } from '../theme';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

// 業者模式左上角的切換鈕：點一下回到消費者模式
export function ModeChip() {
  const { setMode, activeMembership } = useSession();
  return (
    <Pressable testID="to-consumer" onPress={() => setMode('consumer')} accessibilityRole="button" accessibilityLabel="切換到消費者模式" style={s.chip}>
      <Avatar name={activeMembership?.provider_profiles?.public_name ?? activeMembership?.organizations?.name ?? ''} size={24} />
      <Text style={s.t}>業者模式</Text>
      <Icon name="swap" size={14} color={C.ink2} />
    </Pressable>
  );
}
const s = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingLeft: 5, paddingRight: 12, borderRadius: 17, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line },
  t: { fontSize: 13, fontWeight: '600', color: C.ink },
});
