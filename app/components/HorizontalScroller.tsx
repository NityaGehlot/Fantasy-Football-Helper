// components/HorizontalScroller.tsx
// A sideways list of cards with round arrow buttons at its edges, so it's clear there is more
// to the right (or left) and a mouse user can get there without a trackpad swipe.

import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from './Icon';
import { useTheme } from '../context/ThemeContext';
import { shadowFor } from '../theme';

type Props = {
  children: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  snapToInterval?: number;
};

export default function HorizontalScroller({ children, contentContainerStyle, snapToInterval }: Props) {
  const { colors } = useTheme();
  const ref = useRef<ScrollView>(null);
  const [x, setX] = useState(0);
  const [viewW, setViewW] = useState(0);
  const [contentW, setContentW] = useState(0);
  const canLeft = x > 4;
  const canRight = contentW - viewW - x > 4;

  const page = (dir: 1 | -1) => {
    const step = Math.max(viewW * 0.8, snapToInterval ?? 0);
    ref.current?.scrollTo({ x: Math.max(0, x + dir * step), animated: true });
  };

  const arrow = (dir: 1 | -1) => (
    <Pressable
      onPress={() => page(dir)}
      accessibilityRole="button"
      accessibilityLabel={dir === 1 ? 'Show more to the right' : 'Back'}
      style={({ hovered, pressed }: any) => ({
        position: 'absolute',
        top: '50%',
        [dir === 1 ? 'right' : 'left']: 6,
        marginTop: -20,
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: hovered || pressed ? colors.surfaceMuted : colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        ...shadowFor(colors),
      })}
    >
      <Ionicons name={dir === 1 ? 'chevron-forward' : 'chevron-back'} size={20} color={colors.text} />
    </Pressable>
  );

  return (
    <View style={{ position: 'relative' }}>
      <ScrollView
        ref={ref}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={contentContainerStyle}
        decelerationRate="fast"
        snapToInterval={snapToInterval}
        scrollEventThrottle={32}
        onScroll={e => setX(e.nativeEvent.contentOffset.x)}
        onLayout={e => setViewW(e.nativeEvent.layout.width)}
        onContentSizeChange={w => setContentW(w)}
      >
        {children}
      </ScrollView>
      {canLeft && arrow(-1)}
      {canRight && arrow(1)}
    </View>
  );
}
