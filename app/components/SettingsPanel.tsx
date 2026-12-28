// components/SettingsPanel.tsx
// The gear's pop-up: your active league up top (tap to switch), three shortcut tiles, and a
// light/dark/auto switch. Floats under the gear on wide screens; a bottom sheet on phones.

import React, { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { Ionicons } from './Icon';
import HeaderIconButton from './HeaderIconButton';
import LeaguesModal from './LeaguesModal';
import { CloseChip, Grabber, useSheetLayout } from './Sheet';
import { useFantasy } from '../context/FantasyContext';
import { useTheme, useThemedStyles, type ThemeMode } from '../context/ThemeContext';
import { openTutorial } from '../services/onboarding';
import { navigationRef } from '../navigationRef';
import { display, popupSurface, radius, type Palette } from '../theme';

const LOOKS: { mode: ThemeMode; label: string; icon: any }[] = [
  { mode: 'light', label: 'Light', icon: 'sunny-outline' },
  { mode: 'dark', label: 'Dark', icon: 'moon-outline' },
  { mode: 'system', label: 'Auto', icon: 'desktop-outline' },
];

export default function SettingsPanel() {
  const { colors, mode, setMode } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { leagues, activeLeagueId } = useFantasy();
  const { phone, backdrop, sheet } = useSheetLayout();
  const [open, setOpen] = useState(false);
  const [showLeagues, setShowLeagues] = useState(false);
  const league = leagues.find(l => l.leagueId === activeLeagueId);
  const close = () => setOpen(false);
  const go = (screen: 'LocalAi' | 'Extension') => {
    close();
    if (navigationRef.isReady()) navigationRef.navigate(screen);
  };

  const tiles: { label: string; icon: any; onPress: () => void }[] = [
    { label: 'Computer AI', icon: 'desktop-outline', onPress: () => go('LocalAi') },
    { label: 'Extension', icon: 'extension-puzzle-outline', onPress: () => go('Extension') },
    { label: 'App tour', icon: 'compass', onPress: () => { close(); openTutorial(); } },
  ];

  return (
    <>
      <HeaderIconButton icon="settings-outline" label="Settings" onPress={() => setOpen(true)} />
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={[styles.backdrop, phone ? backdrop : styles.anchored]} onPress={close}>
          <Pressable style={[styles.panel, phone ? sheet : [sheet, styles.panelWide]]} onPress={e => e.stopPropagation?.()}>
            {phone && <Grabber />}
            <View style={styles.head}>
              <Text style={styles.title}>Settings</Text>
              <CloseChip onPress={close} />
            </View>

            <Pressable
              style={({ pressed }) => [styles.league, pressed && { opacity: 0.9 }]}
              onPress={() => { close(); setShowLeagues(true); }}
              accessibilityRole="button"
              accessibilityLabel={league ? `League ${league.name}. Switch leagues` : 'Add a league'}
            >
              <View style={styles.leagueWatermark} pointerEvents="none">
                <Ionicons name="trophy" size={120} color={colors.onPrimary} />
              </View>
              <Text style={styles.leagueLabel}>{league ? 'League' : 'No league yet'}</Text>
              <Text style={styles.leagueName} numberOfLines={1}>{league?.name ?? 'Add a league'}</Text>
              <View style={styles.leagueAction}>
                <Text style={styles.leagueActionText}>{league ? (leagues.length > 1 ? `Switch · ${leagues.length}` : 'Manage') : 'Add'}</Text>
                <Ionicons name="chevron-forward" size={14} color={colors.primary} />
              </View>
            </Pressable>

            <View style={styles.tiles}>
              {tiles.map(t => (
                <Pressable
                  key={t.label}
                  onPress={t.onPress}
                  accessibilityRole="button"
                  style={({ pressed, hovered }: any) => [styles.tile, (pressed || hovered) && styles.tileOn]}
                >
                  <View style={styles.tileIcon}>
                    <Ionicons name={t.icon} size={20} color={colors.primary} />
                  </View>
                  <Text style={styles.tileText} numberOfLines={1}>{t.label}</Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.looks} accessibilityRole="radiogroup">
              {LOOKS.map(l => {
                const on = mode === l.mode;
                return (
                  <Pressable
                    key={l.mode}
                    onPress={() => setMode(l.mode)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`${l.label} appearance`}
                    style={[styles.look, on && styles.lookOn]}
                  >
                    <Ionicons name={l.icon} size={16} color={on ? colors.primary : colors.textMuted} />
                    <Text style={[styles.lookText, on && { color: colors.text }]}>{l.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
      <LeaguesModal visible={showLeagues} onClose={() => setShowLeagues(false)} />
    </>
  );
}

const makeStyles = (c: Palette) => ({
  backdrop: { flex: 1, backgroundColor: c.overlay },
  anchored: { alignItems: 'flex-end' as const, justifyContent: 'flex-start' as const, paddingTop: 64, paddingRight: 16 },
  panel: { ...popupSurface(c), padding: 16, gap: 12 },
  panelWide: { width: 340, maxWidth: 340 },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, paddingLeft: 4 },
  title: { ...display, flex: 1, fontSize: 30, lineHeight: 32, color: c.text },
  league: {
    backgroundColor: c.primary, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 16, overflow: 'hidden' as const,
  },
  leagueWatermark: { position: 'absolute' as const, right: -18, top: -14, opacity: 0.14, transform: [{ rotate: '-12deg' }] },
  leagueLabel: { color: c.onPrimary, opacity: 0.8, fontSize: 12, fontWeight: '700' as const },
  leagueName: { ...display, color: c.onPrimary, fontSize: 32, lineHeight: 34, marginTop: 2, marginRight: 40 },
  leagueAction: {
    alignSelf: 'flex-start' as const, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 2, marginTop: 8,
    backgroundColor: c.onPrimary, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4,
  },
  leagueActionText: { color: c.primary, fontWeight: '800' as const, fontSize: 12 },
  tiles: { flexDirection: 'row' as const, gap: 8 },
  tile: { flex: 1, alignItems: 'center' as const, gap: 8, paddingVertical: 14, paddingHorizontal: 6, borderRadius: 18, backgroundColor: c.surfaceMuted },
  tileOn: { backgroundColor: c.primarySoft },
  tileIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: c.surfaceRaised, alignItems: 'center' as const, justifyContent: 'center' as const, transform: [{ rotate: '-6deg' }] },
  tileText: { fontSize: 12, fontWeight: '700' as const, color: c.text },
  looks: { flexDirection: 'row' as const, backgroundColor: c.surfaceMuted, borderRadius: radius.pill, padding: 4 },
  look: { flex: 1, flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 6, paddingVertical: 9, borderRadius: radius.pill },
  lookOn: { backgroundColor: c.surfaceRaised, boxShadow: `0px 1px 3px ${c.shadowColor}, 0px 2px 8px ${c.shadowColor}` },
  lookText: { fontSize: 13, fontWeight: '700' as const, color: c.textMuted },
});
