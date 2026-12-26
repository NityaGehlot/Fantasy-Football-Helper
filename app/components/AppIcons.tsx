// components/AppIcons.tsx
// Icons drawn for FF Helper where the thin-line set has no good match (a football, a first-aid
// kit, the AI sparkle...). Same rules as the rest of the app's icons so they sit together:
// 24×24 grid, 2px stroke, round caps and joins, about 2px padding, no fills.
// `active` adds a soft tint inside the main shape: the selected tab in the side and bottom bars.

import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

import { GLYPHS, type AppIconName } from './appGlyphs';

export { GLYPHS, type AppIconName };

type Props = { name: AppIconName; size?: number; color?: string; active?: boolean; style?: any };

export default function AppIcon({ name, size = 22, color = '#000', active = false, style }: Props) {
  const parts = GLYPHS[name] ?? [];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style} accessibilityElementsHidden importantForAccessibility="no">
      {parts.map((p, i) => {
        const common = {
          stroke: color,
          strokeWidth: 2,
          strokeLinecap: 'round' as const,
          strokeLinejoin: 'round' as const,
          fill: active && p.fill ? color : 'none',
          fillOpacity: active && p.fill ? 0.16 : 0,
        };
        return p.rect ? (
          <Rect key={i} x={p.rect.x} y={p.rect.y} width={p.rect.w} height={p.rect.h} rx={p.rect.r} {...common} />
        ) : (
          <Path key={i} d={p.d!} {...common} />
        );
      })}
    </Svg>
  );
}
