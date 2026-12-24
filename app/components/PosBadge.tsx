// components/PosBadge.tsx
// The QB / RB / WR … badge: a soft tint with same-hue text, the same everywhere in the app.

import React from 'react';
import { Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { positionChip } from '../theme';
import { useTheme } from '../context/ThemeContext';

type Props = { position: string; label?: string; style?: StyleProp<ViewStyle>; textStyle?: StyleProp<TextStyle> };

export default function PosBadge({ position, label, style, textStyle }: Props) {
  const { isDark } = useTheme();
  const { backgroundColor, color } = positionChip(position, isDark);
  return (
    <View style={[{ borderRadius: 6, alignItems: 'center', justifyContent: 'center' }, style, { backgroundColor }]}>
      <Text style={[{ fontWeight: '700', fontSize: 12 }, textStyle, { color }]} numberOfLines={1}>{label ?? position}</Text>
    </View>
  );
}
