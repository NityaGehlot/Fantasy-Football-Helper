// app/screens/FollowingScreen.tsx
// Everything you follow in one place: your teams on top, then your players grouped by what you
// can do with them in your league (on your team / free agents / on other teams), each with this
// week's Sleeper projection and injury tag. Filter by position; tap a row to open the player.
// Wide windows: teams on the left, players on the right. Follow players by searching right here.

import { usePageColumn } from '../components/PageColumn';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '../components/Icon';
import PosBadge from '../components/PosBadge';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../AppNavigator';
import { useFantasy } from '../context/FantasyContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { defenseFollowed, toggleFavoriteDefense, toggleFavoritePlayer, toggleFavoriteTeam, useFavorites } from '../services/favorites';
import {
  FOLLOW_POSITIONS, NFL_DIVISIONS, NFL_TEAM_INFO, groupFollowing, rowsOf, searchPlayersToFollow, teamLogoUrl, textOn, type FollowedPlayer,
} from '../services/following';
import { ownershipMap, type Ownership } from '../services/leagueOwnership';
import { getLeague, getLeagueUsers, getNFLState, getPlayersFromGithub, getRosters } from '../services/sleeperAPI';
import { getWeekProjections, projectedPoints } from '../services/projections';
import { display, getPositionColor, radius, type Palette } from '../theme';

export default function FollowingScreen() {
  const pageColumn = usePageColumn();
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { activeLeagueId, myTeam } = useFantasy();
  const fav = useFavorites();
  const [players, setPlayers] = useState<Record<string, any> | null>(null);
  const [ownership, setOwnership] = useState<Map<string, Ownership> | null>(null);
  const [projections, setProjections] = useState<Record<string, number | null>>({});
  const [week, setWeek] = useState<number | null>(null);
  const [position, setPosition] = useState('ALL');
  const [editingTeams, setEditingTeams] = useState(false);
  const [query, setQuery] = useState('');
  const { width } = useWindowDimensions();
  const wide = width >= 1000;
  const compact = width < 520; // phones: smaller tiles so long names fit four across

  useEffect(() => {
    getPlayersFromGithub().then(setPlayers).catch(() => setPlayers({}));
  }, []);

  // Who owns each player in the league you have open.
  useEffect(() => {
    let cancelled = false;
    setOwnership(null);
    if (!activeLeagueId) return;
    Promise.all([getRosters(activeLeagueId), getLeagueUsers(activeLeagueId).catch(() => [])])
      .then(([rosters, users]) => { if (!cancelled) setOwnership(ownershipMap(rosters as any, users as any, myTeam?.ownerId)); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [activeLeagueId, myTeam?.ownerId]);

  // This week's Sleeper projections in your league's format (PPR / half / standard).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const state = await getNFLState().catch(() => null);
      const season = Number(state?.season);
      const w = Number(state?.week);
      if (!season || !w || String(state?.season_type) !== 'regular') return;
      const [file, league] = await Promise.all([
        getWeekProjections(season, w),
        activeLeagueId ? getLeague(activeLeagueId).catch(() => null) : Promise.resolve(null),
      ]);
      if (cancelled || !file) return;
      const rec = Number((league as any)?.scoring_settings?.rec ?? 1);
      const out: Record<string, number | null> = {};
      for (const [id, entry] of Object.entries(file.players)) out[id] = projectedPoints(entry, rec);
      setWeek(w);
      setProjections(out);
    })();
    return () => { cancelled = true; };
  }, [activeLeagueId]);

  const groups = useMemo(
    () => groupFollowing(fav.players, players ?? {}, activeLeagueId ? ownership : null, projections, position),
    [fav.players, players, ownership, projections, position, activeLeagueId]
  );

  const openPlayer = (id: string) => {
    const p = players?.[id];
    if (p) navigation.navigate('PlayerDetails', { player: p, stats: {}, fantasyPoints: 0 });
  };

  const results = useMemo(() => (players ? searchPlayersToFollow(players, query) : []), [players, query]);
  // Quick adds: players on your fantasy team you don't follow yet.
  const rosterSuggestions = useMemo(
    () =>
      (myTeam?.players ?? [])
        .filter(p => !(p.position === 'DEF' ? defenseFollowed(fav, p.playerId) : fav.players.includes(p.playerId)))
        .slice(0, 10),
    [myTeam, fav.players]
  );

  const headshot = (id: string, position: string, team: string) => {
    if (position === 'DEF') return teamLogoUrl(team || id);
    const p = players?.[id];
    if (p?.espn_id) return `https://a.espncdn.com/i/headshots/nfl/players/full/${p.espn_id}.png`;
    return `https://sleepercdn.com/content/nfl/players/thumb/${id}.jpg`;
  };

  const renderRow = (r: FollowedPlayer) => (
    <Pressable key={r.id} style={styles.row} onPress={() => openPlayer(r.id)}>
      <View style={[styles.avatar, { borderColor: getPositionColor(r.position) }]}>
        <Image source={{ uri: headshot(r.id, r.position, r.team) }} style={styles.avatarImg} resizeMode="cover" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={1}>{r.name}</Text>
        <View style={styles.metaRow}>
          <PosBadge position={r.position} label={r.position || '?'} style={styles.pos} textStyle={styles.posText} />
          <Text style={styles.meta} numberOfLines={1}>
            {r.team}
            {r.injury ? <Text style={{ color: r.injury === 'Q' ? colors.warning : colors.danger, fontWeight: '800' }}>{`  ${r.injury}`}</Text> : null}
            {r.owner && !r.owner.mine ? `  ·  ${r.owner.teamName}` : ''}
          </Text>
        </View>
      </View>
      <View style={styles.projBox}>
        <Text style={styles.proj}>{r.projection !== null ? r.projection.toFixed(1) : '–'}</Text>
        <Text style={styles.projLabel}>{week ? `wk ${week} proj` : 'proj'}</Text>
      </View>
      <Pressable onPress={() => toggleFavoritePlayer(r.id)} hitSlop={10} accessibilityLabel={`Unfollow ${r.name}`}>
        <Ionicons name="star" size={20} color={colors.warning} />
      </Pressable>
    </Pressable>
  );

  // Every tile is the same size: rows always hold four (divisions have four teams; the followed
  // list is padded). A followed team fills with its own color; the rest stay quiet.
  const teamTile = (t: string, picking: boolean) => {
    const info = NFL_TEAM_INFO[t];
    const on = fav.teams.includes(t);
    const color = info?.color ?? colors.primary;
    const ink = on ? (textOn(color) === 'dark' ? '#111827' : '#ffffff') : colors.text;
    return (
      <Pressable
        key={t}
        style={({ hovered }: any) => [
          styles.teamTile,
          compact && styles.teamTileCompact,
          on ? { backgroundColor: color, borderColor: color } : { borderBottomColor: color },
          hovered && !on && { borderColor: color, borderBottomColor: color },
        ]}
        onPress={() => (picking ? toggleFavoriteTeam(t) : navigation.navigate('Team', { team: t }))}
        accessibilityRole="button"
        accessibilityState={picking ? { selected: on } : undefined}
        accessibilityLabel={picking ? `${on ? 'Unfollow' : 'Follow'} the ${info?.city ?? ''} ${info?.name ?? t}` : `${info?.name ?? t} defense`}
      >
        {picking && (
          <View style={[styles.mark, on ? { backgroundColor: '#ffffff' } : null]}>
            <Ionicons name={on ? 'checkmark' : 'add'} size={13} color={on ? color : colors.textSubtle} />
          </View>
        )}
        <View style={[styles.logoWrap, compact && styles.logoWrapCompact]}>
          <Image source={{ uri: teamLogoUrl(t) }} style={compact ? styles.logoCompact : styles.logo} resizeMode="contain" />
        </View>
        <Text style={[styles.teamName, compact && styles.teamNameCompact, { color: ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {info?.name ?? t}
        </Text>
        <Text style={[styles.teamCity, compact && styles.teamCityCompact, on && { color: ink, opacity: 0.8 }]} numberOfLines={1}>{info?.city ?? t}</Text>
      </Pressable>
    );
  };

  const tileRow = (teams: (string | null)[], picking: boolean, key: string) => (
    <View key={key} style={styles.tileRow}>
      {teams.map((t, i) => (
        // Equal slots: the tile fills its slot, so padding never makes one wider than an empty slot.
        <View key={t ?? `${key}-${i}`} style={styles.tileCell}>{t ? teamTile(t, picking) : null}</View>
      ))}
    </View>
  );

  const teamsSection = (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.titleRow}>
          <View style={[styles.iconTile, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="shield-outline" size={16} color={colors.primary} />
          </View>
          <View>
            <Text style={styles.cardTitle}>Teams</Text>
            <Text style={styles.sub}>{fav.teams.length ? `${fav.teams.length} followed · news on Home` : 'Their news shows on Home'}</Text>
          </View>
        </View>
        <Pressable style={styles.editBtn} onPress={() => setEditingTeams(!editingTeams)}>
          <Ionicons name={editingTeams ? 'checkmark' : fav.teams.length ? 'create-outline' : 'add'} size={14} color={colors.primary} />
          <Text style={styles.editText}>{editingTeams ? 'Done' : fav.teams.length ? 'Edit' : 'Add teams'}</Text>
        </Pressable>
      </View>
      {editingTeams ? (
        <>
          <Text style={styles.hint}>Tap a team to follow it. Tap again to unfollow.</Text>
          <View style={styles.divisions}>
            {NFL_DIVISIONS.map(d => (
              <View key={d.name} style={styles.division}>
                <Text style={styles.divisionName}>{d.name}</Text>
                {tileRow(d.teams, true, d.name)}
              </View>
            ))}
          </View>
        </>
      ) : fav.teams.length === 0 ? (
        <Pressable style={styles.emptyBox} onPress={() => setEditingTeams(true)}>
          <View style={styles.logoStrip}>
            {['KC', 'DET', 'PHI', 'SF', 'BUF'].map((t, i) => (
              <View key={t} style={[styles.stripChip, { backgroundColor: NFL_TEAM_INFO[t].color, transform: [{ rotate: `${(i - 2) * 4}deg` }] }]}>
                <Text style={[styles.stripText, { color: textOn(NFL_TEAM_INFO[t].color) === 'dark' ? '#14161c' : '#fff' }]}>{t}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.emptyText}>Pick your teams to get their news and injury updates on Home.</Text>
          <Text style={styles.link}>Choose teams</Text>
        </Pressable>
      ) : (
        <View style={{ gap: 8 }}>{rowsOf([...fav.teams].sort(), 4).map((r, i) => tileRow(r, false, `f${i}`))}</View>
      )}
    </View>
  );

  const searchCard = (
    <View style={styles.card}>
      <View style={styles.titleRow}>
        <View style={[styles.iconTile, { backgroundColor: colors.warningSoft }]}>
          <Ionicons name="star-outline" size={16} color={colors.warning} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>Players</Text>
          <Text style={styles.sub}>{fav.players.length ? `${fav.players.length} followed` : 'Follow players to track their news and projections'}</Text>
        </View>
      </View>
      <View style={styles.searchBox}>
        <Ionicons name="search" size={16} color={colors.textSubtle} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search players to follow"
          placeholderTextColor={colors.textSubtle}
          style={styles.searchInput}
          autoCorrect={false}
          accessibilityLabel="Search players to follow"
        />
        {!!query && (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={16} color={colors.textSubtle} />
          </Pressable>
        )}
      </View>
      {query.trim().length >= 2 && (
        results.length === 0 ? (
          <Text style={styles.hint}>No players match "{query.trim()}".</Text>
        ) : (
          <View>
            {results.map(r => {
              // A team defense is followed through its team.
              const on = r.position === 'DEF' ? defenseFollowed(fav, r.team) : fav.players.includes(r.id);
              return (
                <View key={r.id} style={styles.resultRow}>
                  <Pressable style={styles.resultMain} onPress={() => openPlayer(r.id)}>
                    <View style={[styles.avatarSm, { borderColor: getPositionColor(r.position) }]}>
                      <Image source={{ uri: headshot(r.id, r.position, r.team) }} style={styles.avatarImg} resizeMode="cover" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name} numberOfLines={1}>{r.name}</Text>
                      <Text style={styles.meta}>{r.position} · {r.team}</Text>
                    </View>
                  </Pressable>
                  <Pressable
                    style={[styles.followBtn, on && styles.followBtnOn]}
                    onPress={() => (r.position === 'DEF' ? toggleFavoriteDefense(r.team) : toggleFavoritePlayer(r.id))}
                    accessibilityRole="button"
                    accessibilityLabel={`${on ? 'Unfollow' : 'Follow'} ${r.name}`}
                  >
                    <Ionicons name={on ? 'star' : 'star-outline'} size={14} color={on ? colors.warning : colors.primary} />
                    <Text style={[styles.followText, on && { color: colors.warning }]}>{on ? 'Following' : 'Follow'}</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        )
      )}
      {!query && rosterSuggestions.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>From your team</Text>
          <View style={styles.chips}>
            {rosterSuggestions.map(p => (
              <Pressable key={p.playerId} style={styles.chip} onPress={() => (p.position === 'DEF' ? toggleFavoriteDefense(p.playerId) : toggleFavoritePlayer(p.playerId))} accessibilityLabel={`Follow ${p.fullName}`}>
                <Ionicons name="add" size={13} color={colors.primary} />
                <Text style={styles.chipText} numberOfLines={1}>{p.fullName}</Text>
                <Text style={styles.chipPos}>{p.position}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </View>
  );

  const playersSection = (
    <View style={{ gap: 14 }}>
      {searchCard}
      {fav.players.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {['ALL', ...FOLLOW_POSITIONS].map(p => (
            <Pressable key={p} style={[styles.filter, position === p && styles.filterOn]} onPress={() => setPosition(p)}>
              <Text style={[styles.filterText, position === p && { color: colors.onPrimary }]}>{p === 'ALL' ? 'All' : p}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {!players ? (
        <ActivityIndicator style={{ padding: 24 }} />
      ) : fav.players.length === 0 ? null : groups.length === 0 ? (
        <Text style={styles.hint}>You don't follow any {position} yet.</Text>
      ) : (
        groups.map(g => (
          <View key={g.key} style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.groupTitle}>{g.title}</Text>
              <Text style={styles.count}>{g.players.length}</Text>
            </View>
            {!!g.hint && <Text style={[styles.hint, { marginTop: -4 }]}>{g.hint}</Text>}
            {g.players.map(renderRow)}
          </View>
        ))
      )}
      {!activeLeagueId && fav.players.length > 0 && (
        <Text style={styles.hint}>Open a league on the Fantasy tab to sort these into your team, free agents and trade targets.</Text>
      )}
    </View>
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={[pageColumn, styles.content]}>
      {wide ? (
        <View style={styles.columns}>
          <View style={styles.leftCol}>{teamsSection}</View>
          <View style={styles.rightCol}>{playersSection}</View>
        </View>
      ) : (
        <View style={{ gap: 14 }}>
          {teamsSection}
          {playersSection}
        </View>
      )}
    </ScrollView>
  );
}

const makeStyles = (c: Palette) => ({
  container: { flex: 1, backgroundColor: c.background },
  content: { padding: 20, paddingBottom: 40, width: '100%' as const, maxWidth: 1240, alignSelf: 'center' as const },
  columns: { flexDirection: 'row' as const, gap: 20, alignItems: 'flex-start' as const },
  leftCol: { flex: 1, minWidth: 0 },
  rightCol: { flex: 1, minWidth: 0 },
  card: { backgroundColor: c.surface, borderRadius: 22, borderWidth: 1, borderColor: c.border, padding: 16, gap: 10 },
  cardHeader: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, gap: 10 },
  titleRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10 },
  iconTile: { width: 34, height: 34, borderRadius: 10, alignItems: 'center' as const, justifyContent: 'center' as const, transform: [{ rotate: '-6deg' }] },
  cardTitle: { ...display, fontSize: 26, lineHeight: 28, color: c.text },
  groupTitle: { fontSize: 15, fontWeight: '800' as const, color: c.text },
  sub: { fontSize: 12, color: c.textMuted, marginTop: 1 },
  count: { fontSize: 13, fontWeight: '800' as const, color: c.textMuted },
  hint: { fontSize: 13, color: c.textMuted, lineHeight: 18 },
  label: { fontSize: 12, fontWeight: '700' as const, color: c.textMuted },
  link: { color: c.primary, fontWeight: '700' as const, fontSize: 13 },
  editBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4, backgroundColor: c.primarySoft, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  editText: { color: c.primary, fontWeight: '700' as const, fontSize: 12 },
  divisions: { gap: 14 },
  division: { gap: 6 },
  divisionName: { fontSize: 12, fontWeight: '700' as const, color: c.textMuted },
  tileRow: { flexDirection: 'row' as const, gap: 8 },
  tileCell: { flex: 1, flexBasis: 0, minWidth: 0 },
  teamTile: {
    alignItems: 'center' as const, gap: 4, paddingTop: 12, paddingBottom: 10, paddingHorizontal: 6,
    borderRadius: radius.md, borderWidth: 1, borderColor: c.border, borderBottomWidth: 3, backgroundColor: c.surface,
  },
  mark: {
    position: 'absolute' as const, top: 6, right: 6, width: 18, height: 18, borderRadius: 9,
    alignItems: 'center' as const, justifyContent: 'center' as const,
  },
  logoWrap: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#ffffff', borderWidth: 1, borderColor: c.border, alignItems: 'center' as const, justifyContent: 'center' as const, marginBottom: 2 },
  logo: { width: 32, height: 32 },
  teamName: { fontSize: 14, fontWeight: '800' as const, color: c.text, textAlign: 'center' as const, maxWidth: '100%' as const },
  teamTileCompact: { paddingTop: 10, paddingBottom: 8, paddingHorizontal: 2, gap: 2 },
  logoWrapCompact: { width: 34, height: 34, borderRadius: 17 },
  logoCompact: { width: 24, height: 24 },
  teamNameCompact: { fontSize: 11.5, letterSpacing: -0.2 },
  teamCityCompact: { fontSize: 9.5 },
  teamCity: { fontSize: 11, color: c.textMuted, textAlign: 'center' as const, maxWidth: '100%' as const },
  emptyBox: { alignItems: 'center' as const, gap: 10, paddingVertical: 18, borderRadius: 18, borderWidth: 1, borderStyle: 'dashed' as const, borderColor: c.border },
  logoStrip: { flexDirection: 'row' as const, gap: 6 },
  stripChip: { width: 44, height: 44, borderRadius: 14, alignItems: 'center' as const, justifyContent: 'center' as const },
  stripText: { ...display, fontSize: 18 },
  emptyText: { fontSize: 13, color: c.textMuted, textAlign: 'center' as const, paddingHorizontal: 12 },
  searchBox: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, borderWidth: 1, borderColor: c.border, borderRadius: radius.pill, paddingHorizontal: 14, height: 42, backgroundColor: c.background },
  searchInput: { flex: 1, fontSize: 14, color: c.text, outlineStyle: 'none' as any },
  resultRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, paddingVertical: 7, borderTopWidth: 1, borderTopColor: c.border },
  resultMain: { flex: 1, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10 },
  followBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: c.primarySoft },
  followBtnOn: { backgroundColor: c.warningSoft },
  followText: { fontSize: 12, fontWeight: '700' as const, color: c.primary },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 6 },
  chip: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, paddingHorizontal: 10, paddingVertical: 6, maxWidth: 220 },
  chipText: { fontSize: 13, fontWeight: '600' as const, color: c.text, flexShrink: 1 },
  chipPos: { fontSize: 11, fontWeight: '700' as const, color: c.textSubtle },
  filter: { borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: c.surfaceMuted },
  filterOn: { backgroundColor: c.primary },
  filterText: { fontWeight: '700' as const, fontSize: 13, color: c.text },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, paddingVertical: 9, borderTopWidth: 1, borderTopColor: c.border },
  avatar: { width: 42, height: 42, borderRadius: 21, borderWidth: 2, overflow: 'hidden' as const, backgroundColor: c.surfaceMuted },
  avatarSm: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, overflow: 'hidden' as const, backgroundColor: c.surfaceMuted },
  avatarImg: { width: '100%' as const, height: '100%' as const },
  metaRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, marginTop: 2 },
  pos: { borderRadius: 5, paddingVertical: 1, paddingHorizontal: 5, alignItems: 'center' as const },
  posText: { color: '#fff', fontWeight: '800' as const, fontSize: 10 },
  name: { fontSize: 15, fontWeight: '700' as const, color: c.text },
  meta: { fontSize: 12, color: c.textMuted, flexShrink: 1 },
  projBox: { alignItems: 'flex-end' as const, minWidth: 54 },
  proj: { fontSize: 16, fontWeight: '800' as const, color: c.text },
  projLabel: { fontSize: 10, color: c.textSubtle },
});
