import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import { Avatar } from '../../components/Avatar';
import { ModeSwitchCard } from '../../components/ModeSwitchCard';
import { Card, Divider, Row, Screen } from '../../components/ui';
import { confirm, notice } from '../../lib/confirm';
import { useSession } from '../../lib/session';
import { C, T } from '../../theme';

const soon = () => notice('即將推出', '這個功能會在之後的版本開放。');

export default function Me() {
  const router = useRouter();
  const { profile, session, activeMembership, memberships, setMode, signOut } = useSession();
  const name = profile?.display_name || session?.user.email?.split('@')[0] || '你好';
  const contact = profile?.email || session?.user.email || profile?.phone_e164 || '';
  const pendingInvite = memberships.find((m) => m.status === 'invited');

  return (
    <Screen>
      <View style={{ paddingHorizontal: 20, marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Avatar name={name} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 21, fontWeight: '700', color: C.ink }} numberOfLines={1}>{name}</Text>
          <Text style={T.sub} numberOfLines={1}>{contact}</Text>
        </View>
      </View>

      {activeMembership ? (
        <ModeSwitchCard testID="to-provider" title="切換到業者模式" subtitle={activeMembership.organizations?.name ?? ''} onPress={() => setMode('provider')} />
      ) : (
        <ModeSwitchCard testID="become-provider" icon="sparkle" title="成為業者，免費開始接單"
          subtitle={pendingInvite ? '你有一個店家邀請待接受' : '設計師、店家都可以，熟客預約 0 抽成'} onPress={() => router.push('/become-provider')} />
      )}

      <Card style={{ marginHorizontal: 20, marginTop: 12 }}>
        <Row icon="heart" label="收藏的作品" onPress={soon} /><Divider />
        <Row icon="person" label="追蹤的設計師" onPress={soon} /><Divider />
        <Row icon="starO" label="我的評價" onPress={soon} />
      </Card>
      <Card style={{ marginHorizontal: 20, marginTop: 12 }}>
        <Row icon="card" label="付款方式" onPress={soon} /><Divider />
        <Row icon="bell" label="通知設定" onPress={soon} /><Divider />
        <Row icon="help" label="客服與問題回報" onPress={soon} /><Divider />
        <Row icon="gear" label="帳號與隱私" onPress={soon} />
      </Card>
      <Card style={{ marginHorizontal: 20, marginTop: 12 }}>
        <Row label="登出" danger onPress={async () => { if (await confirm('要登出嗎？', '下次可以用同一個帳號再登入。', '登出')) signOut(); }} />
      </Card>
    </Screen>
  );
}
