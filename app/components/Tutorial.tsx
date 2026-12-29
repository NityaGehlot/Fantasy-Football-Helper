// app/components/Tutorial.tsx
// First-run tour: shown automatically to new users (no leagues saved yet) and any time from
// Help → "Take the tour". Ends with a button to add your league.

import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Modal, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { findTarget, revealTarget, type Rect } from './TourTarget';
import { Ionicons } from './Icon';
import { useSheetLayout } from './Sheet';
import { useFantasy } from '../context/FantasyContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { auth } from '../services/firebase';
import { TOUR_STOP_LABEL, TUTORIAL_STEPS } from '../services/appGuide';
import { finishTutorial, openTutorial, shouldAutoStart, tutorialDone, useTutorialVisible } from '../services/onboarding';
import LeaguesModal from './LeaguesModal';
import BrandMark from './BrandMark';
import { openTourStop } from '../navigationRef';
import { radius, shadowFor, type Palette, popupSurface, display } from '../theme';

export default function Tutorial() {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const visible = useTutorialVisible();
  const { leagues, leaguesLoaded } = useFantasy();
  const [step, setStep] = useState(0);
  const [showLeagues, setShowLeagues] = useState(false);
  const uid = auth.currentUser?.uid ?? 'anon';

  // Start the tour for new accounts once we know they have no leagues.
  useEffect(() => {
    let cancelled = false;
    if (!leaguesLoaded) return;
    tutorialDone(uid).then(done => {
      if (!cancelled && shouldAutoStart(done, leaguesLoaded, leagues.length)) {
        setStep(0);
        openTutorial();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [leaguesLoaded, uid]);

  useEffect(() => {
    if (visible) setStep(0);
  }, [visible]);

  // Each step opens the part of the app it talks about.
  useEffect(() => {
    if (visible) openTourStop(TUTORIAL_STEPS[step].go);
  }, [visible, step]);

  // Find the button this step is about and keep tracking it (the screen may still be opening, scrolling or resizing).
  const win = useWindowDimensions();
  const [spot, setSpot] = useState<Rect | null>(null);
  useEffect(() => {
    setSpot(null);
    const ids = TUTORIAL_STEPS[step].spot;
    if (!visible || !ids?.length) return;
    let alive = true;
    const tick = async () => {
      const r = await findTarget(ids, win);
      if (!alive) return;
      setSpot(prev =>
        prev && r && Math.abs(prev.x - r.x) < 1 && Math.abs(prev.y - r.y) < 1 && prev.width === r.width && prev.height === r.height ? prev : r,
      );
    };
    // Give the screen a moment to open, then bring the part we're talking about into view.
    const reveal = setTimeout(() => revealTarget(ids), 450);
    tick();
    const t = setInterval(tick, 350);
    return () => {
      alive = false;
      clearTimeout(reveal);
      clearInterval(t);
    };
  }, [visible, step, win.width, win.height]);

  // A soft pulse on the ring, unless the person asked for less motion.
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!spot) return;
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (reduce) return;
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(pulse, { toValue: 0, duration: 0, useNativeDriver: true }),
        ]),
      );
      loop.start();
    });
    return () => loop?.stop();
  }, [!!spot]);

  const s = TUTORIAL_STEPS[step];
  const last = step === TUTORIAL_STEPS.length - 1;
  const done = (addLeague = false) => {
    finishTutorial(uid);
    if (addLeague) setShowLeagues(true);
  };
  // The welcome step is a centred card; after that the card moves aside so the screen shows.
  const docked = step > 0;
  // Keep the card off the highlighted button: move it to the top when the button is in the lower half.
  const spotLow = !!spot && spot.y + spot.height / 2 > win.height / 2;

  const sheetLayout = useSheetLayout();
  return (
    <>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => done()}>
        <View
          style={[
            styles.backdrop,
            sheetLayout.backdrop,
            docked && styles.backdropDocked,
            docked && !sheetLayout.phone && styles.backdropCorner,
            spot && styles.backdropClear,
            spotLow && { justifyContent: 'flex-start' as const },
          ]}
        >
          {spot && (
            <View pointerEvents="none" style={[styles.ring, { left: spot.x - 6, top: spot.y - 6, width: spot.width + 12, height: spot.height + 12 }]}>
              <Animated.View
                style={[
                  styles.ringPulse,
                  { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) }] },
                ]}
              />
            </View>
          )}
          <View style={[styles.sheet, sheetLayout.sheet, docked && styles.sheetDocked, spotLow && sheetLayout.phone && styles.sheetTop]}>
            <View style={styles.progress}>
              {TUTORIAL_STEPS.map((_, i) => (
                <View key={i} style={[styles.dot, i <= step && { backgroundColor: colors.primary }]} />
              ))}
            </View>
            {docked && (
              <View style={styles.here}>
                <Ionicons name="location-outline" size={13} color={colors.primary} />
                <Text style={styles.hereText}>{TOUR_STOP_LABEL[s.go]}</Text>
              </View>
            )}
            <ScrollView style={{ maxHeight: docked ? 280 : 420 }} contentContainerStyle={{ alignItems: 'center', gap: 12 }}>
              {docked ? null : s.logo ? (
                <BrandMark size={64} />
              ) : (
                <View style={styles.icon}>
                  <Ionicons name={s.icon as any} size={30} color={colors.primary} />
                </View>
              )}
              <Text style={[styles.title, docked && styles.titleDocked]}>{s.title}</Text>
              <Text style={styles.body}>{s.body}</Text>
              {s.topic === 'extension' && (
                <Pressable
                  style={styles.inlineBtn}
                  onPress={() => finishTutorial(uid)}
                  accessibilityRole="button"
                >
                  <Ionicons name="extension-puzzle-outline" size={16} color={colors.primary} />
                  <Text style={styles.inlineBtnText}>Set it up now</Text>
                </Pressable>
              )}
            </ScrollView>
            <View style={styles.buttons}>
              {step > 0 ? (
                <Pressable style={styles.secondary} onPress={() => setStep(step - 1)}>
                  <Text style={styles.secondaryText}>Back</Text>
                </Pressable>
              ) : (
                <Pressable style={styles.secondary} onPress={() => done()}>
                  <Text style={styles.secondaryText}>Skip tour</Text>
                </Pressable>
              )}
              {last ? (
                <Pressable style={styles.primary} onPress={() => done(leagues.length === 0)}>
                  <Text style={styles.primaryText}>{leagues.length === 0 ? 'Add my league' : 'Done'}</Text>
                </Pressable>
              ) : (
                <Pressable style={styles.primary} onPress={() => setStep(step + 1)}>
                  <Text style={styles.primaryText}>Next</Text>
                </Pressable>
              )}
            </View>
            <Text style={styles.count}>
              {step + 1} of {TUTORIAL_STEPS.length}
            </Text>
          </View>
        </View>
      </Modal>
      <LeaguesModal visible={showLeagues} onClose={() => setShowLeagues(false)} />
    </>
  );
}

const makeStyles = (c: Palette) => ({
  backdrop: { flex: 1, backgroundColor: c.overlay, justifyContent: 'center' as const, alignItems: 'center' as const, padding: 16 },
  sheet: { ...popupSurface(c), maxWidth: 440 },
  // Light scrim so the screen behind stays readable; on wide screens the card sits bottom-right.
  backdropDocked: { backgroundColor: 'rgba(0,0,0,0.18)', ...(Platform.OS === 'web' ? ({ backdropFilter: 'none', WebkitBackdropFilter: 'none' } as any) : null) },
  backdropCorner: { justifyContent: 'flex-end' as const, alignItems: 'flex-end' as const, padding: 24 },
  sheetDocked: { maxWidth: 400, width: '100%' as const, maxHeight: '60%' as const },
  here: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4, alignSelf: 'center' as const, marginBottom: 10, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: c.primarySoft },
  hereText: { fontSize: 12, fontWeight: '800' as const, color: c.primary },
  // With a highlight, the dimming comes from the ring's shadow so the button itself stays bright.
  backdropClear: { backgroundColor: 'transparent' },
  ring: {
    position: 'absolute' as const,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: c.primary,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: `0 0 0 9999px rgba(0,0,0,0.45), 0 0 18px 4px ${c.primary}` } as any)
      : { shadowColor: c.primary, shadowOpacity: 0.9, shadowRadius: 12, shadowOffset: { width: 0, height: 0 } }),
  },
  ringPulse: { position: 'absolute' as const, left: -3, top: -3, right: -3, bottom: -3, borderRadius: 14, borderWidth: 3, borderColor: c.primary },
  sheetTop: { borderTopLeftRadius: 0, borderTopRightRadius: 0, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  titleDocked: { fontSize: 28, lineHeight: 30 },
  progress: { flexDirection: 'row' as const, gap: 5, justifyContent: 'center' as const, marginBottom: 16 },
  dot: { width: 22, height: 5, borderRadius: 3, backgroundColor: c.border },
  icon: { width: 68, height: 68, borderRadius: 22, transform: [{ rotate: '-6deg' }], backgroundColor: c.primarySoft, alignItems: 'center' as const, justifyContent: 'center' as const },
  inlineBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, borderWidth: 1.5, borderColor: c.primary, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  inlineBtnText: { color: c.primary, fontWeight: '800' as const, fontSize: 13 },
  title: { ...display, fontSize: 36, lineHeight: 38, color: c.text, textAlign: 'center' as const },
  body: { fontSize: 14, color: c.textMuted, lineHeight: 21, textAlign: 'center' as const },
  buttons: { flexDirection: 'row' as const, gap: 10, marginTop: 18 },
  primary: { flex: 1, backgroundColor: c.primary, borderRadius: radius.pill, paddingVertical: 13, alignItems: 'center' as const },
  primaryText: { color: c.onPrimary, fontWeight: '800' as const, fontSize: 15 },
  secondary: { flex: 1, backgroundColor: c.surfaceMuted, borderRadius: radius.pill, paddingVertical: 13, alignItems: 'center' as const },
  secondaryText: { color: c.text, fontWeight: '700' as const, fontSize: 15 },
  count: { textAlign: 'center' as const, color: c.textSubtle, fontSize: 12, marginTop: 10 },
});
