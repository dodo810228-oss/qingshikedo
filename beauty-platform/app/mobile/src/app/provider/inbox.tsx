import { Text, View } from 'react-native';
import { ModeChip } from '../../components/ModeChip';
import { EmptyState, Screen } from '../../components/ui';
import { T } from '../../theme';

export default function ProviderInbox() {
  return (
    <Screen>
      <View style={{ paddingHorizontal: 20, marginTop: 6, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={T.h1}>收件匣</Text><ModeChip />
      </View>
      <EmptyState icon="inbox" title="下一段開放" body={'客人的預約請求和訊息會出現在這裡。'} />
    </Screen>
  );
}
