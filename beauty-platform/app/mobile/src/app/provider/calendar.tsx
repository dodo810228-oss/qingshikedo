import { Text, View } from 'react-native';
import { ModeChip } from '../../components/ModeChip';
import { EmptyState, Screen } from '../../components/ui';
import { T } from '../../theme';

export default function ProviderCalendar() {
  return (
    <Screen>
      <View style={{ paddingHorizontal: 20, marginTop: 6, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={T.h1}>行事曆</Text><ModeChip />
      </View>
      <EmptyState icon="cal" title="下一段開放" body={'平台客人、現場或 LINE 來的客人、休息時間n都會整合在同一張行事曆，避免撞單。'} />
    </Screen>
  );
}
