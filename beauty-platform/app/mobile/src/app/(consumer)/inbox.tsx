import { Text, View } from 'react-native';
import { EmptyState, Screen } from '../../components/ui';
import { T } from '../../theme';

export default function Inbox() {
  return (
    <Screen>
      <View style={{ paddingHorizontal: 20, marginTop: 6 }}><Text style={T.h1}>收件匣</Text></View>
      <EmptyState icon="chat" title="還沒有訊息" body={'預約成立後，就能在這裡和設計師傳訊息，\n例如確認款式、傳參考圖。'} />
    </Screen>
  );
}
