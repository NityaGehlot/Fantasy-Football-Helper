// app/components/PopMenu.tsx
// The app's drop-down menu: a rounded floating card (like the other pop-ups) with an optional
// scoreboard-style title, rows with tilted icon badges, a highlighted current choice, and an
// optional pill action at the bottom. Positioning comes from react-native-paper's Menu.

import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Menu } from 'react-native-paper';
import { Ionicons } from './Icon';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { display, radius, type Palette } from '../theme';

export type PopMenuItem = {
  key: string;
  label: string;
  sub?: string;
  icon?: any;
  /** Short text for the badge instead of an icon, e.g. a league's initials */
  badgeText?: string;
  selected?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

export default function PopMenu({
  visible,
  onDismiss,
  anchor,
  title,
  items,
  footer,
  width = 300,
}: {
  visible: boolean;
  onDismiss: () => void;
  anchor: React.ReactNode;
  title?: string;
  items: PopMenuItem[];
  footer?: { label: string; icon?: any; onPress: () => void };
  width?: number;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Menu visible={visible} onDismiss={onDismiss} anchor={anchor as any} anchorPosition="bottom" contentStyle={[styles.card, { width }]}>
      <View accessibilityRole="menu">
        {!!title && <Text style={styles.title}>{title}</Text>}
        {items.map(it => {
          const tint = it.danger ? colors.danger : colors.primary;
          return (
            <Pressable
              key={it.key}
              onPress={it.onPress}
              disabled={it.disabled}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: !!it.selected, disabled: !!it.disabled }}
              style={({ hovered, pressed, focused }: any) => [
                styles.row,
                it.selected && styles.rowOn,
                (hovered || pressed || focused) && !it.selected && styles.rowHover,
                focused && it.selected && { borderWidth: 1, borderColor: colors.primary },
                it.disabled && { opacity: 0.45 },
              ]}
            >
              <View style={[styles.badge, { backgroundColor: it.selected ? tint : colors.surfaceMuted }]}>
                {it.badgeText ? (
                  <Text style={[styles.badgeText, { color: it.selected ? colors.onPrimary : colors.textMuted }]}>{it.badgeText}</Text>
                ) : (
                  <Ionicons name={it.icon ?? 'ellipse-outline'} size={16} color={it.selected ? colors.onPrimary : it.danger ? colors.danger : colors.textMuted} />
                )}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.label, it.danger && { color: colors.danger }, it.selected && { color: colors.primary }]} numberOfLines={1}>
                  {it.label}
                </Text>
                {!!it.sub && <Text style={styles.sub} numberOfLines={1}>{it.sub}</Text>}
              </View>
              {it.selected && <Ionicons name="checkmark" size={18} color={colors.primary} />}
            </Pressable>
          );
        })}
        {footer && (
          <Pressable
            onPress={footer.onPress}
            accessibilityRole="menuitem"
            style={({ hovered, pressed }: any) => [styles.footer, (hovered || pressed) && { backgroundColor: colors.primary }]}
          >
            {({ hovered, pressed }: any) => (
              <>
                <Ionicons name={footer.icon ?? 'add'} size={16} color={hovered || pressed ? colors.onPrimary : colors.primary} />
                <Text style={[styles.footerText, (hovered || pressed) && { color: colors.onPrimary }]}>{footer.label}</Text>
              </>
            )}
          </Pressable>
        )}
      </View>
    </Menu>
  );
}

/** Up to two initials, for a league or team badge */
export const initialsOf = (name: string) =>
  name
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]!.toUpperCase())
    .join('') || '?';

const makeStyles = (c: Palette) => ({
  card: {
    backgroundColor: c.surfaceRaised,
    borderRadius: 22,
    padding: 8,
    borderWidth: 1,
    borderColor: c.border,
    boxShadow: `0px 18px 40px ${c.shadowColor}`,
    marginTop: 6,
  } as any,
  title: { ...display, fontSize: 22, color: c.textMuted, paddingHorizontal: 10, paddingTop: 4, paddingBottom: 6 },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 16, minHeight: 48, outlineWidth: 0 } as any,
  rowOn: { backgroundColor: c.primarySoft },
  rowHover: { backgroundColor: c.surfaceMuted },
  badge: { width: 32, height: 32, borderRadius: 10, alignItems: 'center' as const, justifyContent: 'center' as const, transform: [{ rotate: '-6deg' }] },
  badgeText: { ...display, fontSize: 16 },
  label: { fontSize: 15, fontWeight: '700' as const, color: c.text },
  sub: { fontSize: 12, color: c.textMuted, marginTop: 1 },
  footer: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
    marginTop: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.primary,
    paddingVertical: 10,
    minHeight: 42,
  },
  footerText: { fontSize: 14, fontWeight: '700' as const, color: c.primary },
});
