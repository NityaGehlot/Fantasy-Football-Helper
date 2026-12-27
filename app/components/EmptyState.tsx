// components/EmptyState.tsx
// What a screen shows when there's nothing to show yet: what's missing, and one button to fix it.

import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from './Icon';
import { useTheme } from '../context/ThemeContext';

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
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
        <Ionicons name={icon} size={26} color={colors.primary} />
      </View>
      <Text style={{ fontSize: 19, fontWeight: '700', color: colors.text, textAlign: 'center', letterSpacing: -0.2 }}>{title}</Text>
      <Text style={{ fontSize: 15, lineHeight: 22, color: colors.textMuted, textAlign: 'center', maxWidth: 360 }}>{text}</Text>
      {action && (
        <Pressable
          onPress={action.onPress}
          accessibilityRole="button"
          style={({ pressed }) => ({ marginTop: 8, backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 20, opacity: pressed ? 0.85 : 1 })}
        >
          <Text style={{ color: colors.onPrimary, fontWeight: '700', fontSize: 15 }}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}
