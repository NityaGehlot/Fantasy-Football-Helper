// components/PosBadge.tsx
// The QB / RB / WR … badge: a soft tint with same-hue text, the same everywhere in the app.

import React from 'react';
import { Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { litChip, positionChip } from '../theme';
import { useTheme } from '../context/ThemeContext';

type Props = {
  position: string;
  label?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  /** Still to play this week: the badge lights up in the full, bright position color. */
  lit?: boolean;
  /** Position whose color the lit badge uses (a FLEX slot lights up in the player's own color). */
  litPosition?: string;
};

export default function PosBadge({ position, label, style, textStyle, lit = false, litPosition }: Props) {
  const { isDark } = useTheme();
  const chip = positionChip(position, isDark);
  const bright = lit ? litChip(litPosition || position) : null;
  const backgroundColor = bright?.backgroundColor ?? chip.backgroundColor;
  const color = bright?.color ?? chip.color;
  return (
    <View
      style={[
        { borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
        style,
        { backgroundColor },
        lit && ({ boxShadow: `0px 0px 10px ${bright!.backgroundColor}88` } as any),
      ]}
      accessibilityLabel={lit ? `${label ?? position}, yet to play` : undefined}
    >
      <Text style={[{ fontWeight: '700', fontSize: 12 }, textStyle, { color }]} numberOfLines={1}>{label ?? position}</Text>
    </View>
  );
}

