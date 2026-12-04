import { Tabs } from 'expo-router/js-tabs';
import { tabIcon, useTabScreenOptions } from '../../components/TabBarIcon';

export default function ProviderTabs() {
  return (
    <Tabs screenOptions={useTabScreenOptions()}>
      <Tabs.Screen name="index" options={{ title: '今日', tabBarIcon: tabIcon('sun') }} />
      <Tabs.Screen name="calendar" options={{ title: '行事曆', tabBarIcon: tabIcon('cal') }} />
      <Tabs.Screen name="inbox" options={{ title: '收件匣', tabBarIcon: tabIcon('inbox') }} />
      <Tabs.Screen name="portfolio" options={{ title: '作品', tabBarIcon: tabIcon('grid') }} />
      <Tabs.Screen name="more" options={{ title: '更多', tabBarIcon: tabIcon('menu') }} />
    </Tabs>
  );
}
