import { Text, View } from 'react-native';
import { ModeChip } from '../../components/ModeChip';
import { ModeSwitchCard } from '../../components/ModeSwitchCard';
import { Card, Divider, Row, Screen } from '../../components/ui';
import { confirm, notice } from '../../lib/confirm';
import { useSession } from '../../lib/session';
import { T } from '../../theme';

const soon = () => notice('即將推出', '這個功能會在之後的版本開放。');

export default function More() {
  const { activeMembership, setMode, signOut } = useSession();
  const org = activeMembership?.organizations;
  return (
    <Screen>
      <View style={{ paddingHorizontal: 20, marginTop: 6, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={T.h1}>更多</Text><ModeChip />
      </View>
      <ModeSwitchCard testID="more-to-consumer" title="切換到消費者模式" subtitle="用同一個帳號預約其他設計師" onPress={() => setMode('consumer')} />
      <Card style={{ marginHorizontal: 20, marginTop: 12 }}>
        <Row icon="store" label="店家資料" right={org?.name} onPress={soon} /><Divider />
        <Row icon="scissors" label="服務與價目" onPress={soon} /><Divider />
        <Row icon="clock" label="營業時間與班表" onPress={soon} /><Divider />
        {org?.kind === 'salon' ? <><Row icon="users" label="團隊成員" onPress={soon} /><Divider /></> : null}
        <Row icon="qr" label="我的預約連結與 QR code" onPress={soon} />
      </Card>
      <Card style={{ marginHorizontal: 20, marginTop: 12 }}>
        <Row icon="chart" label="營收報表" onPress={soon} /><Divider />
        <Row icon="card" label="收款設定（綠界）" onPress={soon} /><Divider />
        <Row icon="help" label="業者客服" onPress={soon} />
      </Card>
      <Card style={{ marginHorizontal: 20, marginTop: 12 }}>
        <Row label="登出" danger onPress={async () => { if (await confirm('要登出嗎？', '下次可以用同一個帳號再登入。', '登出')) signOut(); }} />
      </Card>
    </Screen>
  );
}
