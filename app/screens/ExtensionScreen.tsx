// app/screens/ExtensionScreen.tsx
// The FF Helper browser extension: what it does, download + install, connect it to your account
// with a one-time code, and the browsers you've linked.

import { usePageColumn } from '../components/PageColumn';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { TourTarget } from '../components/TourTarget';
import { GuideHero, GuidePanel, HeroChip, StepTrack } from '../components/Guide';
import { Ionicons } from '../components/Icon';
import * as Clipboard from 'expo-clipboard';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { auth } from '../services/firebase';
import { createPairing, unlinkDevice, watchLinkedDevices, type LinkedDevice } from '../services/extensionLink';
import { formatCode, PAIRING_TTL_MS } from '../services/pairingCode';
import { newlyLinked, seenAgo, setupSteps } from '../services/extensionTrades';
import { extensionVersion, tradeButtonState } from '../services/sleeperTrades';
import { radius, type Palette, display } from '../theme';

// Under the site's base path (GitHub Pages serves the app at /Fantasy-Football-Helper/).
const ZIP_PATH = `${process.env.EXPO_BASE_URL ?? ''}/ffhelper-extension.zip`;
// What to do for each setup step (setupSteps says which are done).
const STEP_DETAILS = [
  'Click Download below. Your browser saves ffhelper-extension.zip; double-click it to unzip it into a folder.',
  'In Chrome, Edge or Brave, type chrome://extensions in the address bar and press Enter. Turn on Developer mode (switch at the top right), click Load unpacked (top left) and pick the ffhelper-extension folder. Then click the puzzle-piece icon in the toolbar and pin FF Helper.',
  'Come back to this page and click Connect this browser, or type the code into the FF Helper popup.',
];
const TROUBLESHOOTING: { q: string; a: string }[] = [
  { q: "I don't see Developer mode", a: 'It is a switch at the top right of the chrome://extensions page. In Edge it is on the left side, under Extensions.' },
  { q: 'Safari or Firefox', a: 'The extension works in Chrome, Edge and Brave for now. Open FF Helper in one of those to set it up.' },
  { q: "I'm on my phone", a: 'Phones cannot run browser extensions. Set it up on a computer; the offers then show in the app on your phone too.' },
  { q: 'Connected, but no offers show up', a: 'Open your league on sleeper.com (the Trades page is best). Then click the FF Helper icon and choose Check what I see.' },
];

// Pick a name to show in the extension. Never the email address.
const labelFor = (u: User) => (u.displayName?.trim() || 'your FF Helper account').slice(0, 60);

export default function ExtensionScreen() {
  const pageColumn = usePageColumn();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const wide = useWindowDimensions().width >= 900;
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [devices, setDevices] = useState<LinkedDevice[] | null>(null);
  const [pairing, setPairing] = useState<{ code: string; expiresAt: number } | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [justLinked, setJustLinked] = useState(false);
  // Is the extension installed in this browser? (Its bridge marks the page; web only.)
  const [installedVersion, setInstalledVersion] = useState<string | null>(null);
  const installed = !!installedVersion;
  const [connecting, setConnecting] = useState(false);
  const [openHelp, setOpenHelp] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  // Browsers (id -> link time) when the current code was made, to notice the one that links.
  const devicesAtCode = useRef(new Map<string, number>());

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const check = () => setInstalledVersion(extensionVersion());
    check();
    const id = setInterval(check, 2000); // notices an install without reloading
    return () => clearInterval(id);
  }, []);

  // One click: make a code and hand it to the extension in this browser (it asks you to confirm).
  const connectHere = async () => {
    if (!user || Platform.OS !== 'web') return;
    setConnecting(true);
    setError('');
    try {
      const label = labelFor(user);
      devicesAtCode.current = new Map((devices ?? []).map(d => [d.id, d.linkedAt]));
      const { code } = await createPairing(user.uid, label);
      const w: any = globalThis;
      const result: any = await new Promise(resolve => {
        const onMsg = (e: any) => {
          if (e.source !== w || e.origin !== w.location.origin || e.data?.tag !== 'ffh-pair-result-v1') return;
          w.removeEventListener('message', onMsg);
          resolve(e.data);
        };
        w.addEventListener('message', onMsg);
        w.postMessage({ tag: 'ffh-pair-v1', code, label }, w.location.origin);
        setTimeout(() => { w.removeEventListener('message', onMsg); resolve({ ok: false, error: 'timeout' }); }, 60000);
      });
      if (result.ok) setJustLinked(true);
      else if (result.error !== 'declined') setError(result.error === 'timeout' ? "The extension didn't answer. Reload this page and try again." : "Couldn't connect. Try again, or use a code instead.");
    } catch {
      setError("Couldn't connect. Check your connection and try again.");
    } finally {
      setConnecting(false);
    }
  };
  const linked = (devices?.length ?? 0) > 0;
  const steps = setupSteps({ installed, linked });

  useEffect(() => {
    if (!user) return;
    return watchLinkedDevices(user.uid, d => {
      setDevices(d);
      // A browser linked (or re-linked) while a code was showing.
      if (pairing && newlyLinked(devicesAtCode.current, d)) {
        setPairing(null);
        setJustLinked(true);
      }
    });
  }, [user?.uid, pairing?.code]);

  useEffect(() => {
    if (!pairing) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [pairing?.code]);

  // Copy the code (with its dash: the extension accepts either) and confirm for 2 seconds.
  const copyCode = async () => {
    if (!pairing) return;
    try {
      await Clipboard.setStringAsync(formatCode(pairing.code));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy. Select the code and copy it instead.");
    }
  };

  const makeCode = async () => {
    if (!user) return;
    setCreating(true);
    setError('');
    setJustLinked(false);
    try {
      devicesAtCode.current = new Map((devices ?? []).map(d => [d.id, d.linkedAt]));
      setPairing(await createPairing(user.uid, labelFor(user)));
      setNow(Date.now());
    } catch (e: any) {
      setError("Couldn't make a code. Check your connection and try again.");
    } finally {
      setCreating(false);
    }
  };

  const download = async () => {
    if (Platform.OS !== 'web') return;
    setDownloadError('');
    // Without a built zip the web server answers with the app page, so check first.
    const res = await fetch(ZIP_PATH, { method: 'HEAD' }).catch(() => null);
    if (!res?.ok || !String(res.headers.get('content-type') ?? '').includes('zip')) {
      setDownloadError("The extension download isn't available yet. Run npm run build:extension, then reload.");
      return;
    }
    Linking.openURL(ZIP_PATH).catch(() => undefined);
  };

  const left = pairing ? Math.max(0, pairing.expiresAt - now) : 0;
  const expired = !!pairing && left === 0;
  const mmss = `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}`;

  const doneCount = steps.filter(st => st.done).length;

  const install = (
    <GuidePanel title="Install it" icon="download-outline">
      {tradeButtonState(installedVersion, false) === 'update' && (
        <View style={styles.updateBox}>
          <Ionicons name="refresh-outline" size={18} color={colors.warning} />
          <Text style={styles.updateText}>
            You have version {installedVersion}. Update to 1.1 to send and answer trades from FF Helper: download it again,
            replace the old folder, click the reload arrow on FF Helper in chrome://extensions, then reload sleeper.com.
          </Text>
        </View>
      )}
      {Platform.OS !== 'web' && (
        <Text style={styles.note}>Browser extensions run on computers. Open FF Helper in your computer's browser to download it.</Text>
      )}
      <StepTrack
        steps={steps.map((st, i) => ({
          title: st.title,
          done: st.done,
          body: (
            <>
              <Text style={styles.stepText}>{STEP_DETAILS[i]}</Text>
              {i === 0 && Platform.OS === 'web' && (
                <>
                  <TourTarget id="ext-download" style={{ alignSelf: 'flex-start' }}>
                    <Pressable style={styles.primaryBtn} onPress={download} accessibilityRole="button">
                      <Ionicons name="download-outline" size={18} color={colors.onPrimary} />
                      <Text style={styles.primaryText}>Download the extension</Text>
                    </Pressable>
                  </TourTarget>
                  {!!downloadError && <Text style={styles.error}>{downloadError}</Text>}
                </>
              )}
              {i === 1 && <Text style={styles.kbd} selectable>chrome://extensions</Text>}
            </>
          ),
        }))}
      />
    </GuidePanel>
  );

  const connect = (
    <GuidePanel title="Connect your account" icon="link" accent>
      {!user ? (
        <Text style={styles.note}>Sign in to connect the extension. Offers are saved to your account, so you need one.</Text>
      ) : justLinked ? (
        <View style={styles.linkedBanner}>
          <Ionicons name="checkmark-circle" size={22} color={colors.success} />
          <Text style={styles.linkedText}>Linked. Open your league on sleeper.com and your pending offers will show in the Trades tab.</Text>
        </View>
      ) : pairing && !expired ? (
        <View style={styles.codeCard}>
          <Text style={styles.codeHint}>Enter this code in the extension</Text>
          <Text style={styles.code} selectable accessibilityLabel={`Code ${pairing.code.split('').join(' ')}`}>
            {formatCode(pairing.code)}
          </Text>
          <View style={styles.bar}>
            <View style={[styles.barFill, { width: `${(left / PAIRING_TTL_MS) * 100}%` }]} />
          </View>
          <Pressable style={styles.copyBtn} onPress={copyCode} accessibilityRole="button" accessibilityLabel={copied ? 'Code copied' : 'Copy code'}>
            <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={16} color={copied ? colors.success : colors.primary} />
            <Text style={[styles.copyText, copied && { color: colors.success }]}>{copied ? 'Copied' : 'Copy code'}</Text>
          </Pressable>
          <Text style={styles.codeHint}>Works once, for {mmss} more</Text>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {installed ? (
            <>
              <Pressable style={[styles.primaryBtn, styles.wideBtn]} onPress={connectHere} disabled={connecting} accessibilityRole="button">
                {connecting ? <ActivityIndicator color={colors.onPrimary} /> : <Ionicons name="flash-outline" size={18} color={colors.onPrimary} />}
                <Text style={styles.primaryText}>Connect this browser</Text>
              </Pressable>
              <Text style={styles.note}>The extension asks you to confirm. Using another computer? Get a code instead.</Text>
            </>
          ) : (
            <Text style={styles.note}>Installed it on another computer? Get a code and type it into the FF Helper popup there.</Text>
          )}
          {expired && <Text style={styles.note}>That code expired. Make a new one.</Text>}
          <Pressable style={[installed ? styles.secondaryBtn : styles.primaryBtn, styles.wideBtn]} onPress={makeCode} disabled={creating} accessibilityRole="button">
            {creating ? <ActivityIndicator color={installed ? colors.primary : colors.onPrimary} /> : <Ionicons name="key-outline" size={18} color={installed ? colors.primary : colors.onPrimary} />}
            <Text style={installed ? styles.secondaryText : styles.primaryText}>{expired ? 'Make a new code' : 'Get a connect code'}</Text>
          </Pressable>
          {!!error && <Text style={styles.error}>{error}</Text>}
        </View>
      )}
      {!!user && (devices?.length ?? 0) > 0 && (
        <View style={styles.list}>
          {devices!.map(d => (
            <View key={d.id} style={styles.device}>
              <View style={styles.deviceIcon}><Ionicons name="desktop-outline" size={16} color={colors.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.deviceName}>{d.browser}</Text>
                <Text style={styles.deviceMeta}>
                  {d.lastSyncAt ? `Last saw Sleeper ${seenAgo(d.lastSyncAt, Date.now())}` : 'Waiting for you to open sleeper.com'}
                </Text>
              </View>
              <Pressable onPress={() => unlinkDevice(user.uid, d.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Unlink ${d.browser}`}>
                <Text style={styles.unlink}>Unlink</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </GuidePanel>
  );

  const promise = (
    <GuidePanel title="What it sees" icon="shield-checkmark-outline">
      {[
        { on: true, text: "Trade offers on sleeper.com while you have it open: who's in each and its status" },
        { on: true, text: 'Sends, accepts or declines a trade only after you confirm it here' },
        { on: false, text: 'Never your Sleeper password, or your sign-in (used from your Sleeper tab, never saved or sent)' },
        { on: false, text: 'Never any other website' },
      ].map(row => (
        <View key={row.text} style={styles.promiseRow}>
          <View style={[styles.promiseIcon, { backgroundColor: row.on ? colors.successSoft : colors.dangerSoft }]}>
            <Ionicons name={row.on ? 'eye-outline' : 'lock-closed-outline'} size={14} color={row.on ? colors.success : colors.danger} />
          </View>
          <Text style={styles.promiseItem}>{row.text}</Text>
        </View>
      ))}
    </GuidePanel>
  );

  const help = (
    <GuidePanel title="Having trouble?" icon="help-circle-outline">
      <View style={styles.list}>
        {TROUBLESHOOTING.map((t, i) => (
          <Pressable key={t.q} style={[styles.helpRow, i === 0 && { borderTopWidth: 0 }]} onPress={() => setOpenHelp(openHelp === i ? null : i)} accessibilityRole="button" accessibilityState={{ expanded: openHelp === i }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[styles.deviceName, { flex: 1 }]}>{t.q}</Text>
              <Ionicons name={openHelp === i ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
            </View>
            {openHelp === i && <Text style={styles.stepText}>{t.a}</Text>}
          </Pressable>
        ))}
      </View>
    </GuidePanel>
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={[pageColumn, styles.content]}>
      <GuideHero
        icon="swap-horizontal"
        title="Grade your Sleeper offers"
        lede="Sleeper hides offers until they're accepted. This extension brings the ones sleeper.com shows you into the Trades tab, graded, with counters."
        status={<HeroChip text={doneCount === steps.length ? 'All set' : `${doneCount} of ${steps.length} done`} on={doneCount === steps.length} />}
      />
      {wide ? (
        <View style={styles.cols}>
          <View style={styles.colMain}>{install}</View>
          <View style={styles.colSide}>{connect}{promise}{help}</View>
        </View>
      ) : (
        <>
          {install}
          {connect}
          {promise}
          {help}
        </>
      )}
    </ScrollView>
  );
}

const makeStyles = (c: Palette) => ({
  container: { flex: 1, backgroundColor: c.background },
  content: { padding: 16, paddingBottom: 40, width: '100%' as const, maxWidth: 1040, alignSelf: 'center' as const, gap: 16 },
  cols: { flexDirection: 'row' as const, gap: 16, alignItems: 'flex-start' as const },
  colMain: { flex: 3, minWidth: 0, gap: 16 },
  // Stays in view beside the long column on the web, so there's no dead space under it.
  colSide: { flex: 2, minWidth: 0, gap: 16, ...(Platform.OS === 'web' ? ({ position: 'sticky', top: 16 } as any) : null) },
  primaryBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 8, alignSelf: 'flex-start' as const, backgroundColor: c.primary, borderRadius: radius.pill, paddingHorizontal: 18, minHeight: 44 },
  wideBtn: { alignSelf: 'stretch' as const },
  primaryText: { color: c.onPrimary, fontWeight: '800' as const, fontSize: 14 },
  secondaryBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 8, alignSelf: 'flex-start' as const, borderWidth: 1.5, borderColor: c.primary, borderRadius: radius.pill, paddingHorizontal: 18, minHeight: 44 },
  secondaryText: { color: c.primary, fontWeight: '800' as const, fontSize: 14 },
  note: { fontSize: 13, lineHeight: 19, color: c.textMuted },
  error: { fontSize: 13, color: c.danger },
  stepText: { fontSize: 14, lineHeight: 21, color: c.textMuted },
  kbd: { alignSelf: 'flex-start' as const, fontSize: 13, fontWeight: '700' as const, color: c.text, backgroundColor: c.surfaceMuted, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, fontFamily: Platform.select({ web: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', default: undefined }) },
  updateBox: { flexDirection: 'row' as const, gap: 10, alignItems: 'flex-start' as const, padding: 12, borderRadius: 14, backgroundColor: c.warningSoft },
  updateText: { flex: 1, fontSize: 13, lineHeight: 19, color: c.text },
  copyBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, borderWidth: 1.5, borderColor: c.primary, borderRadius: radius.pill, paddingHorizontal: 16, minHeight: 40 },
  copyText: { color: c.primary, fontWeight: '800' as const, fontSize: 14 },
  // The one bold element: the code, set like a jersey number.
  codeCard: { alignItems: 'center' as const, gap: 10, paddingVertical: 20, paddingHorizontal: 16, borderRadius: 18, backgroundColor: c.primarySoft },
  code: { ...display, fontSize: 60, lineHeight: 60, letterSpacing: 8, color: c.text },
  codeHint: { fontSize: 13, color: c.textMuted },
  bar: { width: '70%' as const, height: 4, borderRadius: 2, backgroundColor: c.surface, overflow: 'hidden' as const },
  barFill: { height: 4, backgroundColor: c.primary },
  linkedBanner: { flexDirection: 'row' as const, gap: 10, alignItems: 'center' as const, padding: 14, borderRadius: 14, backgroundColor: c.successSoft },
  linkedText: { flex: 1, fontSize: 14, lineHeight: 20, color: c.text, fontWeight: '600' as const },
  promiseRow: { flexDirection: 'row' as const, gap: 10, alignItems: 'flex-start' as const },
  promiseIcon: { width: 26, height: 26, borderRadius: 8, alignItems: 'center' as const, justifyContent: 'center' as const },
  promiseItem: { flex: 1, fontSize: 14, lineHeight: 20, color: c.text, paddingTop: 2 },
  list: { borderRadius: 16, borderWidth: 1, borderColor: c.border, overflow: 'hidden' as const },
  helpRow: { paddingHorizontal: 14, paddingVertical: 12, minHeight: 44, justifyContent: 'center' as const, gap: 6, borderTopWidth: 1, borderTopColor: c.border },
  device: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, padding: 12 },
  deviceIcon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: c.primarySoft },
  deviceName: { fontSize: 14, fontWeight: '700' as const, color: c.text },
  deviceMeta: { fontSize: 12, color: c.textMuted, marginTop: 2 },
  unlink: { fontSize: 13, fontWeight: '700' as const, color: c.danger },
});
