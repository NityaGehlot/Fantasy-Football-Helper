// app/components/LiveScoreboard.tsx
// Head-to-head scoreboard card: live points, projected finals and win probability.

import { withAlpha } from './SectionIcon';
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from './Icon';
import { oddsPercents, summarizePositions, type LiveScoreboard as Board, type LiveSide } from '../services/liveMatchup';
import { radius, shadowFor, type Palette } from '../theme';
import { useTheme, useLooseThemedStyles } from '../context/ThemeContext';

function Side({ side, align }: { side: LiveSide; align: 'left' | 'right' }) {
  const styles = useLooseThemedStyles(makeStyles);
  const textAlign = align;
  return (
    <View style={{ flex: 1, alignItems: align === 'left' ? 'flex-start' : 'flex-end' }}>
      <Text style={[styles.teamName, { textAlign }]} numberOfLines={1}>{side.teamName}</Text>
      <Text style={styles.score}>{side.points.toFixed(2)}</Text>
      <Text style={[styles.projected, { textAlign }]}>Proj {side.projectedFinal.toFixed(2)}</Text>
      <Text style={[styles.status, { textAlign }]}>
        {side.playersInProgress > 0 ? `${side.playersInProgress} playing · ` : ''}
        {side.playersYetToPlay} yet to play
      </Text>
      {side.playersYetToPlay > 0 && (side.yetToPlayPositions?.length ?? 0) > 0 && (
        <Text style={[styles.positions, { textAlign }]} numberOfLines={2}>
          {summarizePositions(side.yetToPlayPositions!)}
        </Text>
      )}
    </View>
  );
}

export default function LiveScoreboard({
  board,
  loading,
  error,
  onRefresh,
}: {
  board: Board | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}) {
  const [showHelp, setShowHelp] = useState(false);
  const { colors } = useTheme();
  const styles = useLooseThemedStyles(makeStyles);

  if (!board) {
    return (
      <View style={[styles.card, styles.center]}>
        {loading ? (
          <ActivityIndicator />
        ) : (
          <Text style={styles.muted}>{error ? 'Live scoreboard unavailable right now.' : 'No matchup this week.'}</Text>
        )}
      </View>
    );
  }

  const me = board.me;
  const opp = board.opponent;
  const myWin = opp ? me.winProbability : 1;
  const [myPct, oppPct] = oddsPercents(myWin);
  // The favorite is green and the underdog red (gray when it's a coin flip).
  const toneFor = (p: number, other: number) => (p > other ? colors.success : p < other ? colors.danger : colors.textMuted);
  const myTone = toneFor(myPct, oppPct);
  const oppTone = toneFor(oppPct, myPct);
  const label = board.isLive ? 'Live' : board.isFinal ? 'Final' : 'Projected';

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={[styles.badge, board.isLive ? styles.badgeLive : styles.badgeIdle]}>
          {board.isLive && <View style={styles.liveDot} />}
          <Text style={[styles.badgeText, board.isLive && { color: '#fff' }]}>{label} · Week {board.week}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => setShowHelp(h => !h)} accessibilityLabel="How win odds work">
            <Ionicons name="information-circle-outline" size={20} color={colors.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity onPress={onRefresh} disabled={loading} accessibilityLabel="Refresh live scores">
            {loading ? <ActivityIndicator size="small" /> : <Ionicons name="refresh" size={18} color={colors.primary} />}
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.sidesRow}>
        <Side side={me} align="left" />
        <Text style={styles.vs}>vs</Text>
        {opp ? <Side side={opp} align="right" /> : <View style={{ flex: 1 }} />}
      </View>

      {opp && (
        <View style={{ marginTop: 12 }}>
          <View style={styles.oddsLabels}>
            <Text style={[styles.oddsText, { color: myTone }]}>{myPct}% to win</Text>
            <Text style={[styles.oddsText, { color: oppTone }]}>{oppPct}% to win</Text>
          </View>
          <View style={styles.bar}>
            {/* Your share in the accent, theirs in gray: the percentages carry the good/bad color */}
            <View style={{ flex: Math.max(myPct, 0.1), backgroundColor: colors.primary }} />
            <View style={{ width: 2, backgroundColor: colors.surface }} />
            <View style={{ flex: Math.max(oppPct, 0.1), backgroundColor: colors.border }} />
          </View>
        </View>
      )}

      {showHelp && (
        <Text style={styles.help}>
          Projected = points scored so far + each starter's projection for the part of his game still left.
          Win odds compare both projections and how much they could still swing (more players yet to play = more
          uncertainty). Updates every minute while games are on.
        </Text>
      )}
      {!board.scheduleKnown && (
        <Text style={styles.help}>Game clocks unavailable — projections assume points so far are part of each player's projection.</Text>
      )}
      <Text style={styles.updated}>Updated {new Date(board.updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text>
    </View>
  );
}

const makeStyles = (colors: Palette) => ({
  // The one tinted card on the Fantasy screen: the matchup is what you came for.
  card: { backgroundColor: withAlpha(colors.primary, 0.07), borderRadius: radius.lg, padding: 16, marginTop: 12, borderWidth: 1, borderColor: withAlpha(colors.primary, 0.22) },
  center: { alignItems: 'center', justifyContent: 'center', minHeight: 70 },
  muted: { color: colors.textMuted, fontSize: 13 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  badgeLive: { backgroundColor: colors.danger },
  badgeIdle: { backgroundColor: colors.surfaceMuted },
  badgeText: { fontSize: 12, fontWeight: '600', letterSpacing: 0, color: colors.textMuted },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#fff' },
  sidesRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  vs: { color: colors.textMuted, fontWeight: '700', fontSize: 12 },
  teamName: { fontSize: 14, fontWeight: '700', color: colors.text, maxWidth: '100%' },
  score: { fontSize: 36, lineHeight: 42, fontWeight: '800', color: colors.text, marginTop: 2, letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  projected: { fontSize: 13, color: colors.textMuted, fontWeight: '600', fontVariant: ['tabular-nums'] },
  status: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  positions: { fontSize: 12, color: colors.textMuted, fontWeight: '500', marginTop: 1 },
  oddsLabels: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  oddsText: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  bar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden' },
  help: { fontSize: 12, color: colors.textMuted, marginTop: 10, lineHeight: 17 },
  updated: { fontSize: 11, color: colors.textMuted, marginTop: 8, textAlign: 'right' },
});
