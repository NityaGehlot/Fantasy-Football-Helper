// components/HorizontalScroller.tsx
// Sideways lists of cards with a pair of arrow buttons, so it's clear there is more to see and a
// mouse user can get there without a trackpad swipe. The arrows sit in a header row, never on
// top of the cards.

import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from './Icon';
import { useTheme } from '../context/ThemeContext';

/**
 * Scroll state for one horizontal ScrollView: spread `scrollProps` on it and put `arrows`
 * wherever the screen wants them (usually the right end of the section's header).
 */
export function useHorizontalScroll(snapToInterval?: number) {
  const { colors } = useTheme();
  const ref = useRef<ScrollView>(null);
  const [x, setX] = useState(0);
  const [viewW, setViewW] = useState(0);
  const [contentW, setContentW] = useState(0);
  const canLeft = x > 4;
  const canRight = contentW - viewW - x > 4;
  const overflows = contentW > viewW + 4;

  const page = (dir: 1 | -1) => {
    const step = Math.max(viewW * 0.8, snapToInterval ?? 0);
    ref.current?.scrollTo({ x: Math.max(0, x + dir * step), animated: true });
  };

  const button = (dir: 1 | -1, enabled: boolean) => (
    <Pressable
      onPress={() => page(dir)}
      disabled={!enabled}
      accessibilityRole="button"
      accessibilityLabel={dir === 1 ? 'Show more to the right' : 'Back'}
      style={({ hovered, pressed }: any) => ({
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: enabled && (hovered || pressed) ? colors.surfaceMuted : colors.surface,
        opacity: enabled ? 1 : 0.4,
      })}
    >
      <Ionicons name={dir === 1 ? 'chevron-forward' : 'chevron-back'} size={18} color={colors.text} />
    </Pressable>
  );

  const arrows = overflows ? (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {button(-1, canLeft)}
      {button(1, canRight)}
    </View>
  ) : null;

  const scrollProps = {
    ref,
    horizontal: true,
    showsHorizontalScrollIndicator: false,
    decelerationRate: 'fast' as const,
    snapToInterval,
    scrollEventThrottle: 32,
    onScroll: (e: any) => setX(e.nativeEvent.contentOffset.x),
    onLayout: (e: any) => setViewW(e.nativeEvent.layout.width),
    onContentSizeChange: (w: number) => setContentW(w),
  };

  return { scrollProps, arrows };
}

type Props = {
  children: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  snapToInterval?: number;
};

/** A card row with its arrows in a slim row above it, on the right. */
export default function HorizontalScroller({ children, contentContainerStyle, snapToInterval }: Props) {
  const { scrollProps, arrows } = useHorizontalScroll(snapToInterval);
  return (
    <View>
      {arrows && <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, marginBottom: 8 }}>{arrows}</View>}
      <ScrollView {...scrollProps} contentContainerStyle={contentContainerStyle}>
        {children}
      </ScrollView>
    </View>
  );
}
