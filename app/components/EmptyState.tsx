// components/EmptyState.tsx
// What a screen shows when there's nothing to show yet: what's missing, and one button to fix it.

import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from './Icon';
import { useTheme } from '../context/ThemeContext';
import { display } from '../theme';

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  text: string;
  action?: { label: string; onPress: () => void };
};

export default function EmptyState({ icon, title, text, action }: Props) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 10, backgroundColor: colors.background }}>
      {/* Tilted badge, the app's signature: a violet tile at an angle */}
      <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 6, transform: [{ rotate: '-6deg' }] }}>
        <Ionicons name={icon} size={28} color={colors.onPrimary} />
      </View>
      <Text style={{ ...display, fontSize: 32, lineHeight: 34, color: colors.text, textAlign: 'center' }}>{title}</Text>
      <Text style={{ fontSize: 15, lineHeight: 22, color: colors.textMuted, textAlign: 'center', maxWidth: 360 }}>{text}</Text>
      {action && (
        <Pressable
          onPress={action.onPress}
          accessibilityRole="button"
          style={({ pressed }) => ({ marginTop: 8, backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 12, paddingHorizontal: 24, minHeight: 44, opacity: pressed ? 0.85 : 1 })}
        >
          <Text style={{ color: colors.onPrimary, fontWeight: '700', fontSize: 15 }}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}
