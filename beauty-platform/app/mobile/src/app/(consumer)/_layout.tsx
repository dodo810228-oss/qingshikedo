import { Tabs } from 'expo-router/js-tabs';
import { tabIcon, useTabScreenOptions } from '../../components/TabBarIcon';

export default function ConsumerTabs() {
  return (
    <Tabs screenOptions={useTabScreenOptions()}>
      <Tabs.Screen name="index" options={{ title: '今天', tabBarIcon: tabIcon('sun') }} />
      <Tabs.Screen name="explore" options={{ title: '探索', tabBarIcon: tabIcon('compass') }} />
      <Tabs.Screen name="bookings" options={{ title: '預約', tabBarIcon: tabIcon('cal') }} />
      <Tabs.Screen name="inbox" options={{ title: '收件匣', tabBarIcon: tabIcon('chat') }} />
      <Tabs.Screen name="me" options={{ title: '我的', tabBarIcon: tabIcon('user') }} />
    </Tabs>
  );
}
