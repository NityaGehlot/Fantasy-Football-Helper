// app/components/TradeDeadlineBanner.tsx
// One line on the Trades tab: your league's trade deadline, or that trades are closed.

import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { getApiBaseUrl } from '../services/apiBaseUrl';
import { radius, type Palette } from '../theme';

type Deadline = { deadlineWeek: number | null; open: boolean; weeksLeft: number | null; label: string };

export default function TradeDeadlineBanner({ leagueId }: { leagueId: string }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [d, setD] = useState<Deadline | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${getApiBaseUrl()}/trade-deadline?leagueId=${encodeURIComponent(leagueId)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(v => !cancelled && setD(v))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [leagueId]);

  // Nothing worth saying when the league has no deadline.
  if (!d || d.deadlineWeek === null && d.open) return null;
  const urgent = !d.open || d.weeksLeft === 0;
  const tint = !d.open ? colors.danger : urgent ? colors.warning : colors.textMuted;
  return (
    <View style={[styles.banner, { borderColor: tint }]} accessibilityRole="text">
      <Ionicons name={d.open ? 'time-outline' : 'lock-closed-outline'} size={16} color={tint} />
      <Text style={[styles.text, { color: urgent ? tint : colors.text }]}>
        {d.label}
        {!d.open ? '. Trade ideas are paused until next season.' : ''}
      </Text>
    </View>
  );
}

const makeStyles = (c: Palette) => ({
  banner: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 12, backgroundColor: c.surface },
  text: { flex: 1, fontSize: 13, fontWeight: '700' as const },
});
