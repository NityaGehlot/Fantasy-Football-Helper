// components/HeaderIconButton.tsx
// The round icon buttons in the top bar: same size, same hit area, a soft highlight on hover/press.

import React, { forwardRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from './Icon';
import { useTheme } from '../context/ThemeContext';

type Props = {
  icon?: keyof typeof Ionicons.glyphMap; // leave out when passing children
  label: string;
  onPress: () => void;
  badge?: React.ReactNode;
  children?: React.ReactNode; // custom content instead of an icon (e.g. a profile photo)
};

const HeaderIconButton = forwardRef<View, Props>(function HeaderIconButton({ icon, label, onPress, badge, children }, ref) {
  const { colors } = useTheme();
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      ref={ref as any}
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: 38,
        height: 38,
        borderRadius: 19,
        marginHorizontal: 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed || hover ? colors.surfaceMuted : 'transparent',
      })}
    >
      {children ?? (icon ? <Ionicons name={icon} size={21} color={colors.text} /> : null)}
      {badge}
    </Pressable>
  );
});

export default HeaderIconButton;
