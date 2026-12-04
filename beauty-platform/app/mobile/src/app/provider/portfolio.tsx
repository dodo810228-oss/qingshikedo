import { Text, View } from 'react-native';
import { ModeChip } from '../../components/ModeChip';
import { EmptyState, Screen } from '../../components/ui';
import { T } from '../../theme';

export default function ProviderPortfolio() {
  return (
    <Screen>
      <View style={{ paddingHorizontal: 20, marginTop: 6, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={T.h1}>作品</Text><ModeChip />
      </View>
      <EmptyState icon="grid" title="下一段開放" body={'上傳作品照，客人看到喜歡的作品n就能直接預約這個款式。'} />
    </Screen>
  );
}
