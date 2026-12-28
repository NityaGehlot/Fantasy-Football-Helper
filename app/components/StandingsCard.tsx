// app/components/StandingsCard.tsx
// League table, the way Sleeper and ESPN show it: rank, team, record, points for, streak, with a
// dashed playoff line. "Power" re-sorts by a power score (record + scoring); you can tap a team
// to open its roster.

import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from './Icon';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { buildStandings, gamesBack, type StandingRow } from '../services/standings';
import { display, numeric, radius, shadowFor, type Palette } from '../theme';

type Mode = 'standings' | 'powerRank';

export default function StandingsCard({
  rosters,
  users,
  playoffTeams,
  myOwnerId,
  onOpenTeam,
}: {
  rosters: any[];
  users: any[];
  playoffTeams: number;
  myOwnerId?: string | null;
  onOpenTeam?: (ownerId: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [mode, setMode] = useState<Mode>('standings');
  const [all, setAll] = useState(false);
  const rows = useMemo(() => buildStandings(rosters, users, playoffTeams), [rosters, users, playoffTeams]);
  if (rows.length < 2) return null;

  const played = rows.some(r => r.wins + r.losses + r.ties > 0);
  const sorted = mode === 'powerRank' ? [...rows].sort((a, b) => a.powerRank - b.powerRank) : rows;
  // Collapsed: top 6 plus your team, so the card stays short.
  const mine = sorted.find(r => r.ownerId === myOwnerId);
  const shown = all || sorted.length <= 8 ? sorted : sorted.filter((r, i) => i < 6 || r === mine);

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.badge}>
          <Ionicons name="trophy-outline" size={16} color={colors.onPrimary} />
        </View>
        <Text style={styles.title}>{mode === 'powerRank' ? 'Power rankings' : 'Standings'}</Text>
        <View style={styles.toggle} accessibilityRole="radiogroup">
          {(['standings', 'powerRank'] as Mode[]).map(m => (
            <Pressable
              key={m}
              onPress={() => setMode(m)}
              style={[styles.toggleBtn, mode === m && styles.toggleOn]}
              accessibilityRole="radio"
              accessibilityState={{ selected: mode === m }}
            >
              <Text style={[styles.toggleText, mode === m && styles.toggleTextOn]}>{m === 'powerRank' ? 'Power' : 'Table'}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.colHead}>
        <Text style={[styles.colLabel, styles.rankCol]}>#</Text>
        <Text style={[styles.colLabel, { flex: 1 }]}>Team</Text>
        <Text style={[styles.colLabel, styles.recCol]}>W-L</Text>
        <Text style={[styles.colLabel, styles.pfCol]}>{mode === 'powerRank' ? 'Pts %' : 'PF'}</Text>
        <Text style={[styles.colLabel, styles.streakCol]}>Strk</Text>
      </View>

      {shown.map((r, i) => {
        const rank = mode === 'powerRank' ? r.powerRank : r.rank;
        const isMine = r.ownerId === myOwnerId;
        const cut = mode === 'standings' && playoffTeams > 0 && r.rank === playoffTeams && (i < shown.length - 1 || shown.length < sorted.length);
        const gap = mode === 'standings' && !all && i > 0 && shown[i - 1].rank < r.rank - 1;
        const move = mode === 'powerRank' ? r.rank - r.powerRank : 0;
        return (
          <View key={r.rosterId}>
            {gap && <Text style={styles.gapDots}>···</Text>}
            <Pressable
              onPress={onOpenTeam ? () => onOpenTeam(r.ownerId) : undefined}
              style={({ hovered }: any) => [styles.row, isMine && styles.rowMine, hovered && styles.rowHover]}
              accessibilityRole={onOpenTeam ? 'button' : undefined}
              accessibilityLabel={`${rank}. ${r.name}, ${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ''}, ${r.pf} points`}
            >
              <Text style={[styles.rank, styles.rankCol, r.inPlayoffs && mode === 'standings' && { color: colors.primary }]}>{rank}</Text>
              <View style={styles.teamCell}>
                <View style={[styles.avatar, isMine && { backgroundColor: colors.primary }]}>
                  <Text style={[styles.avatarText, isMine && { color: colors.onPrimary }]}>{initials(r.name)}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.name, isMine && { color: colors.primary }]} numberOfLines={1}>{r.name}</Text>
                  <Sub row={r} rows={rows} mode={mode} move={move} playoffTeams={playoffTeams} played={played} styles={styles} colors={colors} />
                </View>
              </View>
              <Text style={[styles.num, styles.recCol]}>{r.wins}-{r.losses}{r.ties ? `-${r.ties}` : ''}</Text>
              <Text style={[styles.num, styles.pfCol]}>
                {mode === 'powerRank' ? (r.efficiency == null ? '–' : `${Math.round(r.efficiency)}%`) : Math.round(r.pf)}
              </Text>
              <View style={styles.streakCol}>
                {r.streak ? (
                  <Text style={[styles.streak, { color: /W/i.test(r.streak) ? colors.success : colors.danger, backgroundColor: /W/i.test(r.streak) ? colors.successSoft : colors.dangerSoft }]}>
                    {r.streak}
                  </Text>
                ) : (
                  <Text style={styles.dim}>–</Text>
                )}
              </View>
            </Pressable>
            {cut && (
              <View style={styles.cutLine}>
                <View style={styles.cutDash} />
                <Text style={styles.cutText}>Playoff line</Text>
                <View style={styles.cutDash} />
              </View>
            )}
          </View>
        );
      })}

      {sorted.length > 8 && (
        <Pressable onPress={() => setAll(a => !a)} style={styles.more} accessibilityRole="button">
          <Text style={styles.moreText}>{all ? 'Show less' : `All ${sorted.length} teams`}</Text>
        </Pressable>
      )}
    </View>
  );
}

function Sub({ row, rows, mode, move, playoffTeams, played, styles, colors }: any) {
  if (!played) return null;
  if (mode === 'powerRank') {
    if (!move) return <Text style={styles.sub}>Same as table</Text>;
    return (
      <Text style={[styles.sub, { color: move > 0 ? colors.success : colors.danger }]}>
        {move > 0 ? '▲' : '▼'} {Math.abs(move)} vs table
      </Text>
    );
  }
  const gb = playoffTeams ? gamesBack(row as StandingRow, rows, playoffTeams) : 0;
  const recent = (row.recent as string).split('');
  return (
    <View style={styles.subRow}>
      {recent.map((g: string, i: number) => (
        <View key={i} style={[styles.dot, { backgroundColor: g === 'W' ? colors.success : g === 'L' ? colors.danger : colors.textSubtle }]} />
      ))}
      {gb > 0 && <Text style={styles.sub}>{gb} GB</Text>}
    </View>
  );
}

const initials = (name: string) =>
  name
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]!.toUpperCase())
    .join('') || '?';

const makeStyles = (c: Palette) => ({
  card: { backgroundColor: c.surface, borderRadius: 22, padding: 14, marginTop: 14, borderWidth: 1, borderColor: c.border, ...shadowFor(c) },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, marginBottom: 8 },
  badge: { width: 30, height: 30, borderRadius: 10, backgroundColor: c.primary, alignItems: 'center' as const, justifyContent: 'center' as const, transform: [{ rotate: '-6deg' }] },
  title: { ...display, flex: 1, fontSize: 26, color: c.text },
  toggle: { flexDirection: 'row' as const, backgroundColor: c.surfaceMuted, borderRadius: radius.pill, padding: 3 },
  toggleBtn: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill, minHeight: 28, justifyContent: 'center' as const },
  toggleOn: { backgroundColor: c.surface, ...shadowFor(c) },
  toggleText: { fontSize: 12, fontWeight: '700' as const, color: c.textMuted },
  toggleTextOn: { color: c.text },
  colHead: { flexDirection: 'row' as const, alignItems: 'center' as const, paddingHorizontal: 8, paddingBottom: 4 },
  colLabel: { fontSize: 11, fontWeight: '700' as const, color: c.textSubtle },
  rankCol: { width: 22 },
  recCol: { width: 44, textAlign: 'right' as const },
  pfCol: { width: 52, textAlign: 'right' as const },
  streakCol: { width: 44, alignItems: 'flex-end' as const, textAlign: 'right' as const },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 14, minHeight: 48 },
  rowMine: { backgroundColor: c.primarySoft },
  rowHover: { backgroundColor: c.surfaceMuted },
  rank: { ...display, fontSize: 20, color: c.textMuted },
  teamCell: { flex: 1, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, minWidth: 0 },
  avatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: c.surfaceMuted, alignItems: 'center' as const, justifyContent: 'center' as const },
  avatarText: { fontSize: 11, fontWeight: '800' as const, color: c.textMuted },
  name: { fontSize: 14, fontWeight: '700' as const, color: c.text },
  subRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 3, marginTop: 3 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  sub: { fontSize: 11, color: c.textMuted, marginLeft: 3 },
  num: { ...numeric, fontSize: 14, fontWeight: '700' as const, color: c.text },
  streak: { fontSize: 11, fontWeight: '800' as const, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 2, overflow: 'hidden' as const },
  dim: { color: c.textSubtle, fontSize: 13 },
  cutLine: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, marginVertical: 2, paddingHorizontal: 8 },
  cutDash: { flex: 1, borderTopWidth: 1, borderStyle: 'dashed' as const, borderColor: c.primary, opacity: 0.6 },
  cutText: { fontSize: 10, fontWeight: '800' as const, color: c.primary, letterSpacing: 0.4 },
  gapDots: { textAlign: 'center' as const, color: c.textSubtle, fontSize: 12, lineHeight: 12 },
  more: { alignSelf: 'center' as const, paddingVertical: 8, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' as const },
  moreText: { color: c.primary, fontWeight: '700' as const, fontSize: 13 },
});
