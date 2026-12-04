import { Text, View } from 'react-native';
import { C } from '../theme';

export function Avatar({ name, size = 62 }: { name: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.claySoft, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: size * 0.4, fontWeight: '700', color: C.clay }}>{(name || '?').slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}
