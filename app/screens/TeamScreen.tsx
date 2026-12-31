// app/screens/TeamScreen.tsx
// One NFL team: record and rank header in the team's color, then Overview (ranked offense /
// defense / special teams, leaders, fantasy split), Players (usage shares), Games and Depth chart.

import { usePageColumn } from '../components/PageColumn';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '../components/Icon';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { teamSheen, display, getPositionColor, radius, type Palette } from '../theme';
import { getPlayersFromGithub } from '../services/sleeperAPI';
import { teamLogoUrl, textOn } from '../services/following';
import { ordinal, rankTier, shortName, type MetricGroup, type RankedMetric, type UsageRow } from '../services/teamStats';
import {
  getTeamDepth, getTeamOverview, getTeamPlayers, type TeamOverview, type TeamPlayers, type UsageScope,
} from '../services/teamPageData';
import type { DepthGroup } from '../services/teamStats';

type Tab = 'overview' | 'players' | 'games' | 'depth';
const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'players', label: 'Players' },
  { key: 'games', label: 'Games' },
  { key: 'depth', label: 'Depth chart' },
];
const GROUPS: { key: MetricGroup; title: string; icon: string }[] = [
  { key: 'offense', title: 'Offense', icon: 'american-football-outline' },
  { key: 'defense', title: 'Defense', icon: 'shield-outline' },
  { key: 'special', title: 'Special teams', icon: 'flag-outline' },
];
const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)}%`);
// Sleeper leaves out stats that are zero, so a missing number for a player who played is 0.
const n0 = (v: unknown) => (typeof v === 'number' ? String(Math.round(v)) : '0');

export default function TeamScreen() {
  const pageColumn = usePageColumn();
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const team = String(route.params?.team ?? '').toUpperCase();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { width } = useWindowDimensions();
  const wide = width >= 900;

  const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<TeamOverview | null>(null);
  const [overviewError, setOverviewError] = useState(false);
  const [scope, setScope] = useState<UsageScope>('season');
  const [usage, setUsage] = useState<Record<UsageScope, TeamPlayers | null>>({ season: null, last4: null });
  const [depth, setDepth] = useState<DepthGroup[] | null>(null);
  const [players, setPlayers] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    let live = true;
    setOverview(null);
    setOverviewError(false);
    getTeamOverview(team).then(o => live && setOverview(o)).catch(() => live && setOverviewError(true));
    getTeamPlayers(team, 'season').then(p => live && setUsage(u => ({ ...u, season: p }))).catch(() => undefined);
    getPlayersFromGithub().then(p => live && setPlayers(p)).catch(() => undefined);
    return () => { live = false; };
  }, [team]);

  useEffect(() => {
    if (scope === 'last4' && !usage.last4) getTeamPlayers(team, 'last4').then(p => setUsage(u => ({ ...u, last4: p }))).catch(() => undefined);
  }, [scope, team, usage.last4]);

  useEffect(() => {
    if (tab === 'depth' && !depth) getTeamDepth(team).then(setDepth).catch(() => setDepth([]));
  }, [tab, team, depth]);

  useEffect(() => {
    if (overview?.info.name) navigation.setOptions?.({ title: overview.info.name });
  }, [overview?.info.name, navigation]);

  const openPlayer = (id: string) => {
    const p = players?.[id];
    if (p) navigation.navigate('PlayerDetails', { player: p, stats: {}, fantasyPoints: 0 });
  };
  const openDefense = () => {
    const p = players?.[team] ?? { player_id: team, full_name: `${overview?.info.name ?? team} DEF`, position: 'DEF', team };
    navigation.navigate('PlayerDetails', { player: p, stats: {}, fantasyPoints: 0 });
  };

  const info = overview?.info;
  const bandColor = info?.color ?? colors.primary;
  const onBand = textOn(bandColor) === 'dark' ? '#14161c' : '#ffffff';

  return (
    <ScrollView style={styles.page} contentContainerStyle={[pageColumn, styles.pageContent]}>
      {/* Header band in the team's own color: the one loud thing on the page. */}
      <View style={[styles.band, { backgroundColor: bandColor }]}>
        <View style={styles.bandInner}>
          <View style={styles.logoWrap}>
            <Image source={{ uri: teamLogoUrl(team) }} style={styles.logo} resizeMode="contain" accessibilityLabel={`${team} logo`} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.teamName, { color: onBand }]} numberOfLines={1}>{info?.name ?? team}</Text>
            {overview?.record ? (
              <View style={styles.recordRow}>
                <Text style={[styles.record, { color: onBand }]}>{overview.record.summary ?? `${overview.record.wins}-${overview.record.losses}`}</Text>
                {!!overview.record.standing && <Text style={[styles.standing, { color: onBand }]}>{overview.record.standing}</Text>}
              </View>
            ) : (
              <Text style={[styles.standing, { color: onBand }]}>{info?.division ?? ' '}</Text>
            )}
          </View>
        </View>
        {!!info && (
          <View style={styles.chips}>
            {!!info.coach && <BandChip text={`Coach ${info.coach}`} color={onBand} />}
            {info.bye != null && <BandChip text={`Bye week ${info.bye}`} color={onBand} />}
            {!!overview?.record?.streak && <BandChip text={`Streak ${overview.record.streak}`} color={onBand} />}
            {overview?.defenseRank != null && (
              <Pressable onPress={openDefense} accessibilityRole="button" accessibilityLabel="Open the team defense">
                <BandChip text={`Fantasy defense ranks ${ordinal(overview.defenseRank)}`} color={onBand} strong />
              </Pressable>
            )}
          </View>
        )}
      </View>

      <View style={[styles.body, wide && styles.bodyWide]}>
        <View style={[styles.tabs, !wide && styles.tabsFull]} accessibilityRole="tablist">
          {TABS.map(t => (
            <Pressable key={t.key} onPress={() => setTab(t.key)} style={[styles.tab, !wide && styles.tabFull, tab === t.key && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t.key }}>
              <Text style={[styles.tabText, tab === t.key && styles.tabTextOn]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>

        {tab === 'overview' && (
          overviewError ? (
            <Text style={styles.empty}>Team stats didn't load. Check your connection and open the team again.</Text>
          ) : !overview ? (
            <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />
          ) : (
            <>
              <View style={[styles.panels, wide && styles.panelsWide]}>
                {GROUPS.map(g => (
                  <StatPanel key={g.key} title={g.title} icon={g.icon} metrics={overview.metrics.filter(m => m.group === g.key)} wide={wide} />
                ))}
              </View>
              <Text style={styles.rankNote}>Ranks are out of 32 teams, per game where it applies.</Text>
              {usage.season && <Leaders usage={usage.season} onOpen={openPlayer} />}
              {usage.season && usage.season.split.length > 0 && <FantasySplit usage={usage.season} />}
            </>
          )
        )}

        {tab === 'players' && (
          <>
            <View style={styles.scopeRow}>
              {(['season', 'last4'] as UsageScope[]).map(s => (
                <Pressable key={s} onPress={() => setScope(s)} style={[styles.scopeBtn, scope === s && styles.scopeBtnOn]}>
                  <Text style={[styles.scopeText, scope === s && styles.scopeTextOn]}>{s === 'season' ? 'Season' : 'Last 4 games'}</Text>
                </Pressable>
              ))}
              {scope === 'last4' && usage.last4?.weeks?.length ? (
                <Text style={styles.scopeNote}>Weeks {usage.last4.weeks.join(', ')}</Text>
              ) : null}
            </View>
            {usage[scope] ? <UsageTables usage={usage[scope]!} onOpen={openPlayer} /> : <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />}
          </>
        )}

        {tab === 'games' && (overview ? <GameLog overview={overview} onOpenDefense={openDefense} /> : <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />)}

        {tab === 'depth' && (
          depth == null ? <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />
            : depth.length === 0 ? <Text style={styles.empty}>No depth chart for this team right now.</Text>
            : <DepthChart groups={depth} wide={wide} onOpen={openPlayer} />
        )}
      </View>
    </ScrollView>
  );
}

function BandChip({ text, color, strong }: { text: string; color: string; strong?: boolean }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.bandChip, { borderColor: color }, strong && { backgroundColor: color }]}>
      <Text style={[styles.bandChipText, { color }, strong && { color: color === '#ffffff' ? '#14161c' : '#ffffff' }]}>{text}</Text>
    </View>
  );
}

function RankChip({ rank }: { rank: number | null }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  if (rank == null) return <View style={styles.rankChip} />;
  const tier = rankTier(rank);
  const bg = tier === 'top' ? colors.successSoft : tier === 'low' ? colors.dangerSoft : colors.surfaceMuted;
  const fg = tier === 'top' ? colors.success : tier === 'low' ? colors.danger : colors.textMuted;
  return (
    <View style={[styles.rankChip, { backgroundColor: bg }]} accessibilityLabel={`Ranked ${ordinal(rank)} of 32`}>
      <Text style={[styles.rankText, { color: fg }]}>{ordinal(rank)}</Text>
    </View>
  );
}

function StatPanel({ title, icon, metrics, wide }: { title: string; icon: string; metrics: RankedMetric[]; wide: boolean }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={[styles.panel, wide && { flex: 1 }]}>
      <View style={styles.panelHead}>
        <Ionicons name={icon as any} size={17} color={colors.textMuted} />
        <Text style={styles.panelTitle}>{title}</Text>
      </View>
      {metrics.map((m, i) => (
        <View key={m.key} style={[styles.statRow, i === metrics.length - 1 && { borderBottomWidth: 0 }]}>
          <Text style={styles.statLabel} numberOfLines={1}>{m.label}</Text>
          <Text style={styles.statValue}>{m.display}</Text>
          <RankChip rank={m.rank} />
        </View>
      ))}
    </View>
  );
}

function Leaders({ usage, onOpen }: { usage: TeamPlayers; onOpen: (id: string) => void }) {
  const styles = useThemedStyles(makeStyles);
  if (!usage.leaders.length) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Team leaders</Text>
      <View style={styles.leaders}>
        {usage.leaders.map(l => (
          <Pressable key={l.key} style={styles.leader} onPress={() => onOpen(l.id)} accessibilityRole="button">
            <Text style={styles.leaderLabel}>{l.label}</Text>
            <Text style={styles.leaderValue}>{Number.isInteger(l.value) ? l.value.toLocaleString() : l.value.toFixed(1)}</Text>
            <Text style={styles.leaderName} numberOfLines={1}>{l.name}</Text>
            <Text style={[styles.leaderPos, { color: getPositionColor(l.position) }]}>{l.position}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function FantasySplit({ usage }: { usage: TeamPlayers }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Where the fantasy points go</Text>
      <View style={styles.splitBar}>
        {usage.split.map(s => (
          <View key={s.position} style={{ flex: s.share, backgroundColor: getPositionColor(s.position) }} />
        ))}
      </View>
      <View style={styles.splitLegend}>
        {usage.split.map(s => (
          <View key={s.position} style={styles.splitItem}>
            <View style={[styles.splitDot, { backgroundColor: getPositionColor(s.position) }]} />
            <Text style={styles.splitText}>{s.position} {Math.round(s.share * 100)}%</Text>
            <Text style={styles.splitPts}>{s.points.toFixed(1)} pts</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

type Col = { label: string; title: string; get: (r: UsageRow) => string };
const COLS: Record<string, Col[]> = {
  QB: [
    { label: 'Snap', title: 'Snap share', get: r => pct(r.snapShare) },
    { label: 'Yds', title: 'Passing yards', get: r => n0(r.stats.pass_yd) },
    { label: 'TD', title: 'Passing touchdowns', get: r => n0(r.stats.pass_td) },
    { label: 'INT', title: 'Interceptions', get: r => n0(r.stats.pass_int) },
    { label: 'Rush', title: 'Rushing yards', get: r => n0(r.stats.rush_yd) },
  ],
  RB: [
    { label: 'Snap', title: 'Snap share', get: r => pct(r.snapShare) },
    { label: 'Car%', title: 'Share of team carries', get: r => pct(r.carryShare) },
    { label: 'Tgt%', title: 'Share of team targets', get: r => pct(r.targetShare) },
    { label: 'Rush', title: 'Rushing yards', get: r => n0(r.stats.rush_yd) },
    { label: 'TD', title: 'Total touchdowns', get: r => n0((Number(r.stats.rush_td) || 0) + (Number(r.stats.rec_td) || 0)) },
  ],
  WR: [
    { label: 'Snap', title: 'Snap share', get: r => pct(r.snapShare) },
    { label: 'Tgt%', title: 'Share of team targets', get: r => pct(r.targetShare) },
    { label: 'Rec', title: 'Receptions', get: r => n0(r.stats.rec) },
    { label: 'Yds', title: 'Receiving yards', get: r => n0(r.stats.rec_yd) },
    { label: 'TD', title: 'Receiving touchdowns', get: r => n0(r.stats.rec_td) },
  ],
  K: [
    { label: 'FG', title: 'Field goals made', get: r => n0(r.stats.fgm) },
    { label: 'Att', title: 'Field goals tried', get: r => n0(r.stats.fga) },
    { label: 'Long', title: 'Longest field goal', get: r => n0(r.stats.fgm_lng) },
    { label: 'XP', title: 'Extra points made', get: r => n0(r.stats.xpm) },
  ],
  IDP: [
    { label: 'Tkl', title: 'Tackles', get: r => n0(r.stats.idp_tkl) },
    { label: 'Sack', title: 'Sacks', get: r => String(r.stats.idp_sack ?? 0) },
    { label: 'INT', title: 'Interceptions', get: r => n0(r.stats.idp_int) },
    { label: 'PD', title: 'Passes defended', get: r => n0(r.stats.idp_pass_def) },
  ],
};
COLS.TE = COLS.WR;
const TABLES: { title: string; positions: string[]; cols: string; sortKey?: string; limit?: number }[] = [
  { title: 'Quarterbacks', positions: ['QB'], cols: 'QB', limit: 3 },
  { title: 'Running backs', positions: ['RB'], cols: 'RB', limit: 5 },
  { title: 'Receivers', positions: ['WR'], cols: 'WR', limit: 6 },
  { title: 'Tight ends', positions: ['TE'], cols: 'TE', limit: 4 },
  { title: 'Kicker', positions: ['K'], cols: 'K', limit: 2 },
  { title: 'Defenders', positions: ['DL', 'LB', 'DB', 'DE', 'DT', 'CB', 'S'], cols: 'IDP', sortKey: 'idp_tkl', limit: 10 },
];

function UsageTables({ usage, onOpen }: { usage: TeamPlayers; onOpen: (id: string) => void }) {
  const styles = useThemedStyles(makeStyles);
  // On a phone: short names, narrower number columns, and a table that scrolls sideways
  // instead of cutting off its last columns.
  const narrow = useWindowDimensions().width < 600;
  const thS = narrow ? [styles.th, styles.thNarrow] : styles.th;
  const tdS = narrow ? [styles.td, styles.tdNarrow] : styles.td;
  const tables = useMemo(
    () =>
      TABLES.map(t => {
        let rows = usage.rows.filter(r => t.positions.includes(r.position));
        if (t.sortKey) rows = [...rows].sort((a, b) => (Number(b.stats[t.sortKey!]) || 0) - (Number(a.stats[t.sortKey!]) || 0));
        return { ...t, rows: rows.slice(0, t.limit) };
      }).filter(t => t.rows.length > 0),
    [usage]
  );
  if (!tables.length) return <Text style={styles.empty}>No player stats for this stretch yet.</Text>;
  return (
    <View>
      {tables.map(t => {
        const cols = COLS[t.cols];
        const showPts = t.cols !== 'IDP';
        return (
          <View key={t.title} style={styles.section}>
            <Text style={styles.sectionTitle}>{t.title}</Text>
            <View style={styles.table}>
              <ScrollView horizontal={narrow} scrollEnabled={narrow} showsHorizontalScrollIndicator={false} contentContainerStyle={narrow ? undefined : { flexGrow: 1 }}>
              <View style={{ flexGrow: 1 }}>
              <View style={styles.tableHead}>
                <Text style={[styles.th, styles.nameCol, narrow && styles.nameColNarrow]}>Player</Text>
                <View style={styles.numCols}>
                  <Text style={thS} accessibilityLabel="Games played">GP</Text>
                  {cols.map(c => <Text key={c.label} style={thS} accessibilityLabel={c.title}>{c.label}</Text>)}
                  {showPts && <Text style={[thS, styles.ptsCol]} accessibilityLabel="PPR fantasy points">Pts</Text>}
                </View>
              </View>
              {t.rows.map(r => (
                <Pressable key={r.id} style={styles.tr} onPress={() => onOpen(r.id)} accessibilityRole="button" accessibilityLabel={r.name}>
                  <View style={[styles.nameCol, narrow && styles.nameColNarrow, styles.nameCell]}>
                    <Text style={styles.playerName} numberOfLines={1}>{narrow ? shortName(r.name) : r.name}</Text>
                  </View>
                  <View style={styles.numCols}>
                    <Text style={tdS}>{r.gp}</Text>
                    {cols.map(c => <Text key={c.label} style={tdS}>{c.get(r)}</Text>)}
                    {showPts && <Text style={[tdS, styles.ptsCol, styles.ptsVal]}>{r.points.toFixed(1)}</Text>}
                  </View>
                </Pressable>
              ))}
              </View>
              </ScrollView>
            </View>
          </View>
        );
      })}
      <Text style={styles.rankNote}>Snap, carry and target shares are the player's share of the team's total. Points are PPR.</Text>
    </View>
  );
}

function GameLog({ overview, onOpenDefense }: { overview: TeamOverview; onOpenDefense: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  if (!overview.games.length) return <Text style={styles.empty}>No games on the schedule yet.</Text>;
  return (
    <View style={styles.section}>
      <View style={styles.table}>
        <View style={styles.tableHead}>
          <Text style={[styles.th, styles.wkCol]}>Wk</Text>
          <Text style={[styles.th, styles.oppCol]}>Opponent</Text>
          <Text style={[styles.th, styles.resultCol]}>Result</Text>
          <Text style={styles.th} accessibilityLabel="Defense fantasy points">DEF</Text>
          <Text style={styles.th}>Sacks</Text>
          <Text style={styles.th} accessibilityLabel="Takeaways">TO</Text>
        </View>
        {overview.games.map(g => {
          const color = g.result === 'W' ? colors.success : g.result === 'L' ? colors.danger : colors.textMuted;
          return (
            <View key={g.week} style={styles.tr}>
              <Text style={[styles.td, styles.wkCol]}>{g.week}</Text>
              <Text style={[styles.td, styles.oppCol, styles.oppText]}>{g.home ? 'vs' : '@'} {g.opponent}</Text>
              <Text style={[styles.td, styles.resultCol, { color, fontWeight: '800' }]}>
                {g.result ? `${g.result} ${g.us}-${g.them}` : 'Upcoming'}
              </Text>
              <Text style={styles.td}>{g.defPoints == null ? '—' : g.defPoints.toFixed(1)}</Text>
              <Text style={styles.td}>{g.sacks == null ? '—' : g.sacks}</Text>
              <Text style={styles.td}>{g.takeaways == null ? '—' : g.takeaways}</Text>
            </View>
          );
        })}
      </View>
      <Pressable onPress={onOpenDefense} style={styles.linkRow} accessibilityRole="button">
        <Ionicons name="shield-outline" size={15} color={colors.primary} />
        <Text style={styles.linkText}>Open the {overview.info.team} defense's fantasy page</Text>
      </Pressable>
    </View>
  );
}

function DepthChart({ groups, wide, onOpen }: { groups: DepthGroup[]; wide: boolean; onOpen: (id: string) => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.panels, wide && styles.panelsWide]}>
      {groups.map(g => (
        <View key={g.title} style={[styles.panel, wide && { flex: 1 }]}>
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>{g.title}</Text>
          </View>
          {g.slots.map((s, i) => (
            <View key={s.slot} style={[styles.depthRow, i === g.slots.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={styles.depthSlot}>{s.slot}</Text>
              <View style={styles.depthNames}>
                {s.players.map((p, j) => (
                  <Pressable key={p.id} onPress={() => onOpen(p.id)} accessibilityRole="button">
                    <Text style={[styles.depthName, j === 0 && styles.depthStarter]} numberOfLines={1}>{p.name}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const makeStyles = (c: Palette) => ({
  page: { flex: 1, backgroundColor: c.background },
  pageContent: { paddingBottom: 40 },
  band: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 18, ...teamSheen, borderWidth: 0, borderBottomWidth: 1 },
  bandInner: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 16, maxWidth: 1180, width: '100%' as const, alignSelf: 'center' as const },
  logoWrap: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#ffffff', alignItems: 'center' as const, justifyContent: 'center' as const },
  logo: { width: 52, height: 52 },
  teamName: { ...display, fontSize: 40, lineHeight: 42 },
  recordRow: { flexDirection: 'row' as const, alignItems: 'baseline' as const, gap: 10, marginTop: 2, flexWrap: 'wrap' as const },
  record: { fontSize: 22, fontWeight: '800' as const, fontVariant: ['tabular-nums'] as any },
  standing: { fontSize: 14, fontWeight: '600' as const, opacity: 0.85 },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8, marginTop: 14, maxWidth: 1180, width: '100%' as const, alignSelf: 'center' as const },
  bandChip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, opacity: 0.95 },
  bandChipText: { fontSize: 12, fontWeight: '700' as const },
  body: { paddingHorizontal: 16, paddingTop: 14, width: '100%' as const, alignSelf: 'center' as const },
  bodyWide: { maxWidth: 1180 + 32 },
  tabs: { flexDirection: 'row' as const, gap: 4, backgroundColor: c.surfaceMuted, borderRadius: radius.pill, padding: 4, alignSelf: 'flex-start' as const, flexWrap: 'wrap' as const },
  tabsFull: { alignSelf: 'stretch' as const, flexWrap: 'nowrap' as const },
  tab: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: radius.pill },
  tabFull: { flex: 1, paddingHorizontal: 4, alignItems: 'center' as const },
  tabOn: { backgroundColor: c.surface },
  tabText: { fontSize: 13, fontWeight: '700' as const, color: c.textMuted },
  tabTextOn: { color: c.text },
  empty: { color: c.textMuted, padding: 24, textAlign: 'center' as const },
  panels: { gap: 14, marginTop: 16 },
  panelsWide: { flexDirection: 'row' as const, alignItems: 'flex-start' as const },
  panel: { backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14, paddingBottom: 4 },
  panelHead: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 7, paddingTop: 14, paddingBottom: 8 },
  panelTitle: { fontSize: 16, fontWeight: '800' as const, color: c.text },
  statRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: c.border },
  statLabel: { flex: 1, fontSize: 13, color: c.textMuted },
  statValue: { fontSize: 15, fontWeight: '800' as const, color: c.text, fontVariant: ['tabular-nums'] as any },
  rankChip: { width: 46, alignItems: 'center' as const, borderRadius: radius.pill, paddingVertical: 3 },
  rankText: { fontSize: 11.5, fontWeight: '800' as const },
  rankNote: { fontSize: 12, color: c.textSubtle, marginTop: 10 },
  section: { marginTop: 22 },
  sectionTitle: { fontSize: 17, fontWeight: '800' as const, color: c.text, marginBottom: 10 },
  leaders: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 10 },
  leader: { flexGrow: 1, flexBasis: 170, backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: 12 },
  leaderLabel: { fontSize: 12, color: c.textMuted },
  leaderValue: { ...display, fontSize: 32, lineHeight: 34, color: c.text, marginTop: 2 },
  leaderName: { fontSize: 13, fontWeight: '700' as const, color: c.text, marginTop: 4 },
  leaderPos: { fontSize: 11, fontWeight: '800' as const, marginTop: 1 },
  splitBar: { flexDirection: 'row' as const, height: 14, borderRadius: 7, overflow: 'hidden' as const, gap: 2 },
  splitLegend: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 16, marginTop: 10 },
  splitItem: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6 },
  splitDot: { width: 10, height: 10, borderRadius: 5 },
  splitText: { fontSize: 13, fontWeight: '700' as const, color: c.text },
  splitPts: { fontSize: 12, color: c.textMuted },
  scopeRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, marginTop: 16, flexWrap: 'wrap' as const },
  scopeBtn: { borderWidth: 1, borderColor: c.border, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: c.surface },
  scopeBtnOn: { borderColor: c.primary, backgroundColor: c.primarySoft },
  scopeText: { fontSize: 13, fontWeight: '700' as const, color: c.textMuted },
  scopeTextOn: { color: c.primary },
  scopeNote: { fontSize: 12, color: c.textSubtle },
  table: { backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, overflow: 'hidden' as const },
  tableHead: { flexDirection: 'row' as const, alignItems: 'center' as const, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: c.surfaceMuted },
  th: { width: 52, textAlign: 'right' as const, fontSize: 11.5, fontWeight: '800' as const, color: c.textMuted },
  tr: { flexDirection: 'row' as const, alignItems: 'center' as const, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.border },
  td: { width: 52, textAlign: 'right' as const, fontSize: 13, color: c.text, fontVariant: ['tabular-nums'] as any },
  nameCol: { flex: 1, minWidth: 110, textAlign: 'left' as const },
  nameColNarrow: { flex: 0, width: 112, minWidth: 112 },
  thNarrow: { width: 42 },
  tdNarrow: { width: 42 },
  nameCell: { paddingRight: 8 },
  playerName: { fontSize: 13.5, fontWeight: '700' as const, color: c.text },
  numCols: { flexDirection: 'row' as const, alignItems: 'center' as const },
  ptsCol: { width: 58 },
  ptsVal: { fontWeight: '800' as const },
  wkCol: { width: 30, textAlign: 'left' as const },
  oppCol: { flex: 1, minWidth: 80, textAlign: 'left' as const },
  oppText: { fontWeight: '700' as const },
  resultCol: { width: 90, textAlign: 'left' as const },
  linkRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, marginTop: 12 },
  linkText: { color: c.primary, fontWeight: '700' as const, fontSize: 13 },
  depthRow: { flexDirection: 'row' as const, gap: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: c.border },
  depthSlot: { width: 44, fontSize: 12, fontWeight: '800' as const, color: c.textMuted, paddingTop: 1 },
  depthNames: { flex: 1, gap: 3 },
  depthName: { fontSize: 13, color: c.textMuted },
  depthStarter: { color: c.text, fontWeight: '700' as const },
});
