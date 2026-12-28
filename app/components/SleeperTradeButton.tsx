// app/components/SleeperTradeButton.tsx
// "Send in Sleeper" / "Accept" / "Decline": runs the trade in Sleeper through the FF Helper
// browser extension after a confirm that names the other team and both sides. Shows nothing
// without the extension (the existing "Propose in Sleeper" steps cover that), and a link to
// update it when it's too old.

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from './Icon';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { getNFLState, getRosters } from '../services/sleeperAPI';
import { sleeperLeagueUrl } from '../services/tradeFormat';
import {
  confirmTradeText, extensionVersion, markOfferHandled, newRequestId, rosterCheck, runTradeAction, tradeButtonState, tradeResultText,
  type TradeAction, type TradeResult,
} from '../services/sleeperTrades';
import { radius, type Palette } from '../theme';

type Side = { id: string; name: string }[];

type Props = {
  kind: TradeAction['kind'];
  leagueId: string;
  partner: { rosterId: number; teamName: string };
  myRosterId: number;
  give: Side;
  get: Side;
  /** accept / reject only */
  transactionId?: string;
  leg?: number;
  /** Draft picks / FAAB that also move, named in the confirm */
  extras?: { give: string[]; get: string[] };
  onDone?: (r: TradeResult) => void;
};

const LABEL: Record<TradeAction['kind'], string> = { propose: 'Send in Sleeper', accept: 'Accept', reject: 'Decline' };
const ICON: Record<TradeAction['kind'], string> = { propose: 'paper-plane', accept: 'checkmark', reject: 'close' };

export default function SleeperTradeButton({ kind, leagueId, partner, myRosterId, give, get, transactionId, leg, extras, onDone }: Props) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<any>();
  const [version, setVersion] = useState<string | null>(() => (Platform.OS === 'web' ? extensionVersion() : null));
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<TradeResult | null>(null);

  // The extension marks the page as it loads; check again shortly in case it was late.
  useEffect(() => {
    if (Platform.OS !== 'web' || version) return;
    const t = setTimeout(() => setVersion(extensionVersion()), 1500);
    return () => clearTimeout(t);
  }, [version]);

  const state = tradeButtonState(version, running);
  if (state === 'hidden') return null;
  if (state === 'update') {
    return (
      <Pressable onPress={() => navigation.navigate('Extension')} accessibilityRole="link">
        <Text style={styles.update}>Update the extension to {kind === 'propose' ? 'send' : 'answer'} trades from here</Text>
      </Pressable>
    );
  }

  const press = async () => {
    setResult(null);
    const names = Object.fromEntries([...give, ...get].map(p => [p.id, p.name]));
    if (kind === 'propose') {
      try {
        const rosters = await getRosters(leagueId, { force: true });
        const moved = rosterCheck(rosters as any, myRosterId, partner.rosterId, give.map(p => p.id), get.map(p => p.id), names);
        if (moved) {
          setResult({ ok: false, error: 'roster_changed', message: moved });
          return;
        }
      } catch {
        // Couldn't refresh rosters: Sleeper itself refuses a trade whose players moved.
      }
    }
    const ok = (globalThis as any).confirm?.(confirmTradeText(kind, partner.teamName, give.map(p => p.name), get.map(p => p.name), extras));
    if (!ok) return;
    // Sleeper answers an offer for the current week ("leg") unless we were told it.
    let week = Number(leg) || 0;
    if (kind !== 'propose' && !week) week = Number((await getNFLState().catch(() => null))?.week) || 1;
    const base = { requestId: newRequestId(), leagueId: String(leagueId), createdAt: Date.now() };
    const action: TradeAction =
      kind === 'propose'
        ? { ...base, kind, myRosterId, partnerRosterId: partner.rosterId, give: give.map(p => p.id), get: get.map(p => p.id) }
        : { ...base, kind, transactionId: String(transactionId ?? ''), leg: week };
    setRunning(true);
    const r = await runTradeAction(action);
    setRunning(false);
    setResult(r);
    if (r.ok && kind !== 'propose' && transactionId) markOfferHandled(String(transactionId));
    onDone?.(r);
  };

  const danger = kind === 'reject';
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={press}
        disabled={running}
        accessibilityRole="button"
        style={({ hovered }: any) => [styles.btn, danger ? styles.btnDanger : styles.btnPrimary, hovered && { opacity: 0.9 }, running && { opacity: 0.7 }]}
      >
        {running ? (
          <ActivityIndicator size="small" color={danger ? colors.danger : colors.onPrimary} />
        ) : (
          <Ionicons name={ICON[kind] as any} size={15} color={danger ? colors.danger : colors.onPrimary} />
        )}
        <Text style={danger ? styles.btnDangerText : styles.btnPrimaryText}>{running ? 'Working in Sleeper…' : LABEL[kind]}</Text>
      </Pressable>
      {result && (
        <View>
          <Text style={[styles.result, { color: result.ok ? colors.success : colors.danger }]}>{tradeResultText(result, kind, partner.teamName)}</Text>
          {!result.ok && result.error === 'dry_run' && !!result.message && <Text style={styles.dry} selectable>{result.message}</Text>}
          {!result.ok && result.error !== 'dry_run' && (
            <Pressable onPress={() => Linking.openURL(sleeperLeagueUrl(leagueId)).catch(() => undefined)} accessibilityRole="link">
              <Text style={styles.fallback}>Or do it yourself in Sleeper</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const makeStyles = (c: Palette) => ({
  wrap: { gap: 6, flex: 1 },
  btn: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 6, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 12 },
  btnPrimary: { backgroundColor: c.primary },
  btnPrimaryText: { color: c.onPrimary, fontWeight: '700' as const, fontSize: 13 },
  btnDanger: { backgroundColor: c.surfaceMuted, borderWidth: 1, borderColor: c.danger },
  btnDangerText: { color: c.danger, fontWeight: '700' as const, fontSize: 13 },
  result: { fontSize: 13, fontWeight: '600' as const },
  dry: { fontSize: 11, color: c.textMuted },
  fallback: { fontSize: 13, color: c.primary, fontWeight: '600' as const, marginTop: 2 },
  update: { fontSize: 13, color: c.primary, fontWeight: '600' as const, paddingVertical: 6 },
});
