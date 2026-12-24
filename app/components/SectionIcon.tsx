// components/SectionIcon.tsx
// A small tinted tile in front of a section title, so each part of a screen has its own colour.

import React from 'react';
import { View } from 'react-native';
import { Ionicons } from './Icon';
import { useTheme } from '../context/ThemeContext';

/** The section hues: used for tiles and tints only, never for body text. */
export const SECTION_HUES = {
  news: '#f59e0b',
  favorites: '#e11d48',
  trending: '#16a34a',
  compare: '#5140e0',
  extension: '#0ea5e9',
} as const;

/** `#rrggbb` plus an alpha (0–1) as an 8-digit hex colour. */
export function withAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, '0');
  return `${hex.slice(0, 7)}${a}`;
}

export default function SectionIcon({ icon, hue, size = 32 }: { icon: keyof typeof Ionicons.glyphMap; hue: string; size?: number }) {
  const { isDark } = useTheme();
  return (
    <View
      style={{ width: size, height: size, borderRadius: size * 0.31, backgroundColor: withAlpha(hue, isDark ? 0.2 : 0.12), alignItems: 'center', justifyContent: 'center' }}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Ionicons name={icon} size={size * 0.53} color={hue} />
    </View>
  );
}
