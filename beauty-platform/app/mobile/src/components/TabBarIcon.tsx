import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '../theme';
import { Icon, type IconName } from './Icon';

// 設計稿的分頁圖示：選中時顏色變深，下方有一個陶土色小圓點
export function tabIcon(name: IconName) {
  return function TabIcon({ focused }: { focused: boolean }) {
    return <Icon name={name} color={focused ? C.ink : C.ink3} />;
  };
}


// 分頁列：高度依手機底部安全區計算，中文標籤不會被切到
export function useTabScreenOptions() {
  const insets = useSafeAreaInsets();
  return {
    headerShown: false,
    tabBarActiveTintColor: C.ink,
    tabBarInactiveTintColor: C.ink3,
    tabBarLabelStyle: { fontSize: 10.5, lineHeight: 14, fontWeight: '500' as const, marginTop: 3, flexShrink: 0 },
    tabBarIconStyle: { width: 24, height: 24, flexShrink: 0 },
    tabBarItemStyle: { height: 50 },
    tabBarStyle: { backgroundColor: 'rgba(251,249,246,0.97)', borderTopColor: C.line, height: 64 + insets.bottom, paddingTop: 6, paddingBottom: insets.bottom > 0 ? insets.bottom : 8 },
    sceneStyle: { backgroundColor: C.bg },
  };
}
