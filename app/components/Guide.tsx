// app/components/Guide.tsx
// Shared pieces for the how-to pages (browser extension, AI on your computer):
// a team-sheen hero banner, a numbered "drive chart" of step cards, and a titled panel.

import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from './Icon';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { display, radius, shade, shadowFor, teamSheen, type Palette } from '../theme';

/** Banner at the top of a guide: big scoreboard title, one line of why, and an optional status chip. */
export function GuideHero({ icon, title, lede, status }: { icon: any; title: string; lede: string; status?: React.ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.hero}>
      <View style={styles.heroMark} aria-hidden pointerEvents="none">
        <Ionicons name={icon} size={150} color="rgba(255,255,255,0.10)" />
      </View>
      <View style={styles.heroBadge} aria-hidden>
        <Ionicons name={icon} size={26} color="#ffffff" />
      </View>
      <Text style={styles.heroTitle} accessibilityRole="header">{title}</Text>
      <Text style={styles.heroLede}>{lede}</Text>
      {status}
    </View>
  );
}

/** A small pill for the hero, e.g. "2 of 3 done" or "Off". */
export function HeroChip({ text, on }: { text: string; on?: boolean }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.chip, on && styles.chipOn]}>
      <View style={[styles.chipDot, on && styles.chipDotOn]} />
      <Text style={styles.chipText}>{text}</Text>
    </View>
  );
}

export type GuideStep = { title: string; body?: React.ReactNode; done?: boolean };

/** Steps as a connected track: tilted number badges on a line, each step in its own card. */
/** sentences: titles are full instructions, so set them as body text rather than bold headings. */
export function StepTrack({ steps, sentences = false }: { steps: GuideStep[]; sentences?: boolean }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View>
      {steps.map((st, i) => {
        const last = i === steps.length - 1;
        return (
          <View key={`${i}-${st.title}`} style={styles.stepRow}>
            <View style={styles.rail}>
              <View style={[styles.badge, st.done && styles.badgeDone]}>
                {st.done ? (
                  <Ionicons name="checkmark" size={20} color="#ffffff" accessibilityLabel="Done" />
                ) : (
                  <Text style={styles.badgeNum}>{i + 1}</Text>
                )}
              </View>
              {!last && <View style={[styles.line, st.done && { backgroundColor: colors.success }]} />}
            </View>
            <View style={[styles.stepCard, st.done && styles.stepCardDone, last && { marginBottom: 0 }]}>
              <Text style={[sentences ? styles.stepSentence : styles.stepTitle, st.done && { color: colors.textMuted }]}>{st.title}</Text>
              {!st.done && st.body}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** A titled card section. */
export function GuidePanel({ title, icon, children, accent }: { title: string; icon?: any; children: React.ReactNode; accent?: boolean }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.panel, accent && styles.panelAccent]}>
      <View style={styles.panelHead}>
        {!!icon && (
          <View style={styles.panelIcon} aria-hidden>
            <Ionicons name={icon} size={16} color={colors.primary} />
          </View>
        )}
        <Text style={styles.panelTitle} accessibilityRole="header">{title}</Text>
      </View>
      {children}
    </View>
  );
}

const makeStyles = (c: Palette) => {
  // Deep enough for white text in both themes.
  const heroBg = shade(c.primary, c.background === '#0b1020' ? -0.5 : -0.15);
  return {
    hero: { ...teamSheen, borderWidth: 0, backgroundColor: heroBg, borderRadius: 26, padding: 22, paddingTop: 20, gap: 8, overflow: 'hidden' as const, boxShadow: `0px 12px 28px ${c.shadowColor}` },
    heroMark: { position: 'absolute' as const, right: -18, bottom: -34, transform: [{ rotate: '-12deg' }] },
    heroBadge: { width: 46, height: 46, borderRadius: 14, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', transform: [{ rotate: '-6deg' }], marginBottom: 4 },
    heroTitle: { ...display, fontSize: 48, lineHeight: 48, color: '#ffffff', maxWidth: 560 },
    heroLede: { fontSize: 15, lineHeight: 22, color: 'rgba(255,255,255,0.86)', maxWidth: 560 },
    chip: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 7, alignSelf: 'flex-start' as const, marginTop: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.22)' },
    chipOn: { backgroundColor: 'rgba(22,163,74,0.35)' },
    chipDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.55)' },
    chipDotOn: { backgroundColor: '#4ade80' },
    chipText: { color: '#ffffff', fontSize: 13, fontWeight: '800' as const },
    stepRow: { flexDirection: 'row' as const, gap: 12 },
    rail: { width: 40, alignItems: 'center' as const },
    badge: { width: 40, height: 40, borderRadius: 12, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: c.primary, transform: [{ rotate: '-6deg' }], zIndex: 1 },
    badgeDone: { backgroundColor: c.success },
    badgeNum: { ...display, fontSize: 26, lineHeight: 28, color: c.onPrimary },
    line: { flex: 1, width: 3, borderRadius: 2, marginVertical: 4, backgroundColor: c.primarySoft },
    stepCard: { flex: 1, minWidth: 0, backgroundColor: c.surface, borderRadius: 18, borderWidth: 1, borderColor: c.border, padding: 14, gap: 10, marginBottom: 12, ...shadowFor(c) },
    stepCardDone: { backgroundColor: c.surfaceMuted, borderColor: 'transparent', boxShadow: 'none' },
    stepSentence: { fontSize: 15, lineHeight: 22, fontWeight: '600' as const, color: c.text, paddingTop: 1 },
    stepTitle: { fontSize: 16, fontWeight: '800' as const, color: c.text, paddingTop: 1 },
    panel: { backgroundColor: c.surface, borderRadius: 22, borderWidth: 1, borderColor: c.border, padding: 16, gap: 12, ...shadowFor(c) },
    panelAccent: { borderColor: c.primary, borderWidth: 1.5 },
    panelHead: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10 },
    panelIcon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: c.primarySoft, transform: [{ rotate: '-6deg' }] },
    panelTitle: { ...display, fontSize: 26, lineHeight: 28, color: c.text },
  };
};
