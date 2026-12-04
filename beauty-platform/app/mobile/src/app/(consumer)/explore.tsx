import { Text, View } from 'react-native';
import { EmptyState, Screen } from '../../components/ui';
import { T } from '../../theme';

export default function Explore() {
  return (
    <Screen>
      <View style={{ paddingHorizontal: 20, marginTop: 6 }}><Text style={T.h1}>探索</Text></View>
      <EmptyState icon="compass" title="作品牆即將開放" body={'設計師上傳作品後，這裡會用瀑布牆呈現，\n每張作品都會標出價格和最早可約時間。'} />
    </Screen>
  );
}
