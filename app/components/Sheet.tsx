// components/Sheet.tsx
// The look every pop-up shares: a soft card that rises from the bottom on phones (a sheet with a
// grab handle) and floats centered on wider screens, with a scoreboard-type title and a round
// close button. Pop-ups keep their own content; they take the layout and header from here.

import React from 'react';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from './Icon';
import { useTheme } from '../context/ThemeContext';
import { display, type Palette } from '../theme';

export const SHEET_BREAKPOINT = 600;

const reduceMotion = () =>
  Platform.OS === 'web' && typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// RN-web reads these keyframe styles; native ignores them (Modal's fade still runs there).
const riseIn = (fromY: number): any =>
  reduceMotion()
    ? {}
    : {
        animationKeyframes: [{ '0%': { opacity: 0, transform: [{ translateY: fromY }, { scale: fromY ? 1 : 0.97 }] }, '100%': { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] } }],
        animationDuration: '220ms',
        animationTimingFunction: 'cubic-bezier(0.2, 0.9, 0.3, 1)',
        animationFillMode: 'both',
      };

/** Backdrop and card placement for the current window: bottom sheet on phones, centered card otherwise. */
export function useSheetLayout() {
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const phone = width < SHEET_BREAKPOINT;
  const backdrop = phone
    ? { justifyContent: 'flex-end' as const, alignItems: 'stretch' as const, padding: 0 }
    : { justifyContent: 'center' as const, alignItems: 'center' as const, padding: 16 };
  const blur: any = Platform.OS === 'web' ? { backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' } : {};
  const sheet: any = phone
    ? { maxWidth: '100%', width: '100%', borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 0, maxHeight: '92%', paddingTop: 10, paddingBottom: 28, ...riseIn(40) }
    : riseIn(0);
  return { phone, backdrop: [backdrop, blur], sheet, colors };
}

/** Small pill at the top of a phone sheet. */
export function Grabber() {
  const { colors } = useTheme();
  return <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: 10 }} />;
}

/** Round close (or back) button used in every pop-up header. */
export function CloseChip({ onPress, label = 'Close', icon = 'close' }: { onPress: () => void; label?: string; icon?: any }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed, hovered }: any) => ({
        width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center',
        backgroundColor: pressed || hovered ? colors.border : colors.surfaceMuted,
      })}
    >
      <Ionicons name={icon} size={18} color={colors.text} />
    </Pressable>
  );
}

type HeaderProps = {
  title: string;
  subtitle?: string;
  icon?: any;
  onClose?: () => void;
  onBack?: () => void;
  right?: React.ReactNode;
};

/** Title row: optional icon badge, scoreboard-type title, optional actions, close chip. */
export function SheetHeader({ title, subtitle, icon, onClose, onBack, right }: HeaderProps) {
  const { colors } = useTheme();
  const { phone } = useSheetLayout();
  return (
    <View>
      {phone && <Grabber />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: subtitle ? 4 : 12 }}>
        {onBack && <CloseChip onPress={onBack} label="Back" icon="arrow-back" />}
        {icon && !onBack && (
          <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-6deg' }] }}>
            <Ionicons name={icon} size={18} color={colors.primary} />
          </View>
        )}
        <Text style={titleStyle(colors)} numberOfLines={2}>{title}</Text>
        {right}
        {onClose && <CloseChip onPress={onClose} />}
      </View>
      {!!subtitle && <Text style={{ fontSize: 13, color: colors.textMuted, marginBottom: 12, lineHeight: 18 }}>{subtitle}</Text>}
    </View>
  );
}

export const titleStyle = (c: Palette) => ({ ...display, flex: 1, fontSize: 30, lineHeight: 32, color: c.text });
