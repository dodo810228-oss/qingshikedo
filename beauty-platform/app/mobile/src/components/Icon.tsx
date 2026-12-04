import { SvgXml } from 'react-native-svg';
import { ICONS, type IconName } from './icon-paths';
import { C } from '../theme';

type Props = { name: IconName; size?: number; color?: string; filled?: boolean; strokeWidth?: number };

export function Icon({ name, size = 22, color = C.ink, filled = false, strokeWidth = 1.8 }: Props) {
  const attrs = filled
    ? `fill="${color}" stroke="none"`
    : `fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"`;
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ${attrs}>${ICONS[name]}</svg>`;
  return <SvgXml xml={xml} width={size} height={size} />;
}
export type { IconName };
