import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Image,
  FlatList,
  Alert,
  ActivityIndicator,
} from "react-native";

import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { RootStackParamList } from "../AppNavigator";

import { getPlayersFromGithub } from "../services/sleeperAPI";
import SearchBarAndFilter from '../components/SearchBarAndFilter';
import { getPlayerStatsByWeek } from "../services/nflApi";

import { useTheme, useLooseThemedStyles } from '../context/ThemeContext';
import { getPositionColor, radius, type Palette } from '../theme';
import { Ionicons } from '../components/Icon';

type NavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  "ComparePlayer"
>;

export default function ComparePlayerScreen({ route }: any) {
  const { colors: th } = useTheme();
  const styles = useLooseThemedStyles(makeStyles);
  const navigation = useNavigation<NavigationProp>();
  const player = route?.params?.player ?? null;
  // Support entry with no initial player: allow user to pick two players from this screen
  const [playerOne, setPlayerOne] = useState<any>(player || null);

  const [allPlayers, setAllPlayers] = useState<any[]>([]);

  const [playerOneStats, setPlayerOneStats] = useState<any>(null);
  const [playerTwoStats, setPlayerTwoStats] = useState<any>(null);

  const [loadingStatsOne, setLoadingStatsOne] = useState<boolean>(false);
  const [loadingStatsTwo, setLoadingStatsTwo] = useState<boolean>(false);

  const [selectedPlayer, setSelectedPlayer] = useState<any>(null);
  // which player card is currently active for selection: 'one' or 'two'
  const [activeSlot, setActiveSlot] = useState<'one' | 'two' | null>(null);

  const [loading, setLoading] = useState(true);
  const [comparing, setComparing] = useState<boolean>(false);
  const [comparedOnce, setComparedOnce] = useState<boolean>(false);
  const [lastComparedPair, setLastComparedPair] = useState<{one?: string|number, two?: string|number}>({});

  const [viewMode, setViewMode] = useState<"season" | "week">("season");
  const [selectedWeek, setSelectedWeek] = useState(1);
  const [statScope, setStatScope] = useState<'regular' | 'post' | 'all'>('regular');

  const getHeadshot = (p: any) => {
    if (p?.espn_id)
      return `https://a.espncdn.com/i/headshots/nfl/players/full/${p.espn_id}.png`;

    if (p?.player_id)
      return `https://sleepercdn.com/content/nfl/players/thumb/${p.player_id}.jpg`;

    return "https://upload.wikimedia.org/wikipedia/commons/1/14/No_Image_Available.jpg";
  };

  function getPositionGroup(pos: string | undefined) {
    const p = (pos || "").toUpperCase().trim();

    if (!p) return "OTHER";

    // WR and TE are comparable
    if (p === "WR" || p === "TE") return "WRTE";

    // Defensive line group
    // Group frontline defensive and linebacker positions together so they
    // are all comparable to one another (DL/DE/DT/NT/EDGE/LB/ILB/OLB/etc).
    if (["DT", "DE", "DL", "NT", "EDGE", "LB", "ILB", "MLB", "OLB"].includes(p)) return "FRONT";

    // Defensive backs group (CB, S, FS, SS, DB)
    if (p === "CB" || p === "S" || p === "FS" || p === "SS" || p === "DB") return "DB";

    // Keep common single-letter positions grouped normally
    if (p === "QB") return "QB";
    if (p === "RB") return "RB";
    if (p === "K") return "K";
    if (p === "DEF") return "DEF";

    return p;
  }

  function canCompare(aPos: string | undefined, bPos: string | undefined) {
    const aGroup = getPositionGroup(aPos);
    const bGroup = getPositionGroup(bPos);

    if (aGroup === bGroup) return true;

    // Allow defensive linemen (DL) to be compared with linebackers (LB)
    const dlLbCompatible = (aGroup === 'DL' && bGroup === 'LB') || (aGroup === 'LB' && bGroup === 'DL');
    if (dlLbCompatible) return true;

    return false;
  }

  const normalizeName = (value?: string) => String(value || "").trim().toLowerCase();

  const isIndividualDefensivePosition = (position: string) => {
    const pos = String(position || '').toUpperCase().trim();
    return [
      "DL",
      "DE",
      "DT",
      "EDGE",
      "LB",
      "ILB",
      "OLB",
      "CB",
      "DB",
      "S",
      "SS",
      "FS",
    ].includes(pos);
  };

  const getPlayerNFLStats = (playerId: string | number, week: number, playerStatsData: any[], sleeperPlayerProp?: any) => {
    if (!playerStatsData) return null;

    const sleeperPlayer = sleeperPlayerProp || currentPlayerForMatch || player; // explicit override preferred

    const weekMatches = playerStatsData.filter(
      (p: any) => Number(String(p.week).trim()) === Number(week)
    );

    const sleeperPosition = String(sleeperPlayer.position_for_FFHelper || sleeperPlayer.position || sleeperPlayer.position_listed_on_sleeper || "").toUpperCase().trim();
    if (sleeperPosition === "DEF") {
      const defId = `DEF_${sleeperPlayer.team}`;
      return weekMatches.find((p: any) => String(p.player_id) === defId) || null;
    }

    const idMatch = weekMatches.find(
      (p: any) => String(p.player_id) === String(playerId)
    );
    if (idMatch) return idMatch;

    const fullName = sleeperPlayer.full_name?.toLowerCase().trim();
    if (!fullName) return null;
    const sleeperTeam = String(sleeperPlayer.team || "").toUpperCase().trim();

    const normalize = (name: string) =>
      String(name || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ');

    const normalizedFullName = normalize(fullName);

    const isDefensiveIndividual = isIndividualDefensivePosition(sleeperPosition);

    const byName = (p: any) => normalize(p?.player_name) === normalizedFullName;
    const byPartialName = (p: any) => {
      const jsonName = normalize(p?.player_name);
      if (!jsonName) return false;
      return jsonName.includes(normalizedFullName) || normalizedFullName.includes(jsonName);
    };
    const byTeam = (p: any) => {
      if (!sleeperTeam) return true;
      return String(p?.team || "").toUpperCase().trim() === sleeperTeam;
    };

    if (isDefensiveIndividual) {
      const defenseExact = weekMatches.find((p: any) => byName(p) && byTeam(p));
      if (defenseExact) return defenseExact;

      const defensePartial = weekMatches.find((p: any) => byPartialName(p) && byTeam(p));
      if (defensePartial) return defensePartial;

      const defenseNameOnly = weekMatches.find((p: any) => byName(p) || byPartialName(p));
      if (defenseNameOnly) return defenseNameOnly;
    }

    const nameTeamMatch = weekMatches.find((p: any) => byName(p) && byTeam(p) && String(p?.position || "").toUpperCase().trim() === sleeperPosition);
    if (nameTeamMatch) return nameTeamMatch;

    const namePositionMatch = weekMatches.find(
      (p: any) => byName(p) && String(p?.position || "").toUpperCase().trim() === sleeperPosition
    );
    if (namePositionMatch) return namePositionMatch;

    const nameOnlyMatch = weekMatches.find((p: any) => byName(p) && String(p?.position || "").toUpperCase().trim() === sleeperPosition);
    if (nameOnlyMatch) return nameOnlyMatch;

    const partialTeamMatch = weekMatches.find((p: any) => byPartialName(p) && byTeam(p) && String(p?.position || "").toUpperCase().trim() === sleeperPosition);
    if (partialTeamMatch) return partialTeamMatch;

    const nameMatch = weekMatches.find(
      (p: any) => byPartialName(p) && String(p?.position || "").toUpperCase().trim() === sleeperPosition
    );

    return nameMatch || null;
  };

  // helper to allow getPlayerNFLStats to use the current comparing player when matching for loadStats
  let currentPlayerForMatch: any = null;

  useEffect(() => {
    loadPlayers();
  }, []);

  async function loadPlayers() {
    const players = await getPlayersFromGithub();

    // Normalize players to ensure a `position` field exists (some feeds use
    // `position_listed_on_nflreadr` or `position_listed_on_sleeper`). Also
    // keep only entries with a name and team.
    const arr = Object.values(players || {}).map((p: any) => {
      const normalizedPos = (p.position || p.position_for_FFHelper || p.position_listed_on_sleeper || p.position_listed_on_sleeper || '').toString().trim();

      return {
        ...p,
        position: normalizedPos || undefined,
      };
    }).filter((p: any) => p.position && p.full_name);

    arr.sort((a: any, b: any) =>
      a.full_name.localeCompare(b.full_name)
    );

    // Also pull team-defense rows from the week1 stats and add them as selectable players
    try {
      const weekStats = await getPlayerStatsByWeek(1);
      const defRows = (weekStats || []).filter((r: any) => String(r.player_id || '').startsWith('DEF_'));

      defRows.forEach((d: any) => {
        const exists = arr.find((p: any) => String(p.player_id) === String(d.player_id));
        if (!exists) {
          arr.push({
            player_id: d.player_id,
            full_name: d.player_name || `${d.team} DEF`,
            position: 'DEF',
            team: d.team || String(d.player_name || '').split(' ')[0],
            espn_id: undefined,
          });
        }
      });

      arr.sort((a: any, b: any) => a.full_name.localeCompare(b.full_name));
    } catch (err) {
      console.warn('Failed to load defense team rows for selection:', err);
    }

    setAllPlayers(arr);

    setLoading(false);
  }

  async function loadStats(currentPlayer: any, first: boolean, scope: 'regular' | 'post' | 'all' = 'all', weekOverride?: number) {
    if (first) setLoadingStatsOne(true);
    else setLoadingStatsTwo(true);

    currentPlayerForMatch = currentPlayer;

    try {
      let totals: any = {};
      let gamesCount = 0;
      let byeCount = 0;
      let eliminatedCount = 0;

      // determine week range based on scope unless a specific week is requested
      if (typeof weekOverride === 'number') {
        const week = weekOverride;
        const stats = await getPlayerStatsByWeek(week);
        const row = getPlayerNFLStats(currentPlayer.player_id, week, stats, currentPlayer);
        if (row) {
          // played flag: count as played if explicit or if kicker had any FG/XP activity
          const pos = String(currentPlayer.position || currentPlayer.position_for_FFHelper || '').toUpperCase().trim();
          const rowPlayed = Boolean(row?.game_played) || (
            pos === 'K' && (
              Number(row?.fg_att || 0) > 0 || Number(row?.fg_made || 0) > 0 || Number(row?.pat_att || 0) > 0 || Number(row?.pat_made || 0) > 0
            )
          );
          totals.played = rowPlayed ? 1 : 0;
          // capture an injury/team status string if available
          totals.injury_status = row?.team_status || row?.injury_status || '';

          Object.keys(row).forEach((key) => {
            const value = Number(row[key]);
            if (!isNaN(value)) {
              totals[key] = (totals[key] || 0) + value;
            }
          });
        }
      } else {
        const start = scope === 'post' ? 19 : 1;
        const end = scope === 'regular' ? 18 : 22;

        for (let week = start; week <= end; week++) {
          const stats = await getPlayerStatsByWeek(week);

          const row = getPlayerNFLStats(currentPlayer.player_id, week, stats, currentPlayer);

          if (!row) continue;

          // Count played games: explicit flag or infer for kickers with FG/XP activity
          const pos = String(currentPlayer.position || currentPlayer.position_for_FFHelper || '').toUpperCase().trim();
          const rowPlayed = Boolean(row?.game_played) || (
            pos === 'K' && (
              Number(row?.fg_att || 0) > 0 || Number(row?.fg_made || 0) > 0 || Number(row?.pat_att || 0) > 0 || Number(row?.pat_made || 0) > 0
            )
          );
          if (rowPlayed) {
            gamesCount++;
          }

          const teamStatus = String(row?.team_status ?? '').toLowerCase().trim();
          if (teamStatus === 'bye-week') byeCount++;
          if (teamStatus === 'eliminated') eliminatedCount++;

          Object.keys(row).forEach((key) => {
            const value = Number(row[key]);

            if (!isNaN(value)) {
              totals[key] = (totals[key] || 0) + value;
            }
          });
        }
      }

      // Normalize fumble recovery totals: some feeds use `fumble_recovery_opp`
      totals.fumbles_recovered = (totals.fumbles_recovered || 0) + (totals.fumble_recovery_opp || 0);

      totals.games = gamesCount;
      totals.bye_weeks = byeCount;
      totals.eliminated_weeks = eliminatedCount;

      if (first) setPlayerOneStats(totals);
      else setPlayerTwoStats(totals);
    } finally {
      currentPlayerForMatch = null;
      if (first) setLoadingStatsOne(false);
      else setLoadingStatsTwo(false);
    }
  }

  // Note: removed background preload — stats load only when Compare is pressed

  // Auto-reload stats when user has previously compared this exact pair
  useEffect(() => {
    if (!comparedOnce) return;
    if (!playerOne || !selectedPlayer) return;
    // ensure it's the same pair
    if (String(lastComparedPair.one) !== String(playerOne.player_id) || String(lastComparedPair.two) !== String(selectedPlayer.player_id)) return;

    const weekOverride = viewMode === 'week' ? selectedWeek : undefined;

    (async () => {
      setComparing(true);
      setPlayerOneStats(null);
      setPlayerTwoStats(null);
      try {
        if (typeof weekOverride === 'number') {
          await Promise.all([loadStats(playerOne, true, statScope, weekOverride), loadStats(selectedPlayer, false, statScope, weekOverride)]);
        } else {
          await Promise.all([loadStats(playerOne, true, statScope), loadStats(selectedPlayer, false, statScope)]);
        }
      } catch (err) {
        console.warn('Auto-reload after compare failed', err);
      } finally {
        setComparing(false);
      }
    })();
  }, [comparedOnce, statScope, selectedWeek, viewMode, playerOne, selectedPlayer, lastComparedPair]);

  // Compare automatically as soon as two comparable players are picked (no button needed).
  const incompatible = !!playerOne && !!selectedPlayer && !canCompare(playerOne.position, selectedPlayer.position);
  useEffect(() => {
    if (!playerOne || !selectedPlayer || incompatible) return;
    if (String(lastComparedPair.one) === String(playerOne.player_id) && String(lastComparedPair.two) === String(selectedPlayer.player_id)) return;
    setLastComparedPair({ one: playerOne.player_id, two: selectedPlayer.player_id });
    setComparedOnce(true);
  }, [playerOne, selectedPlayer, incompatible]);

  // Reset comparedOnce when either player changes to a different player
  useEffect(() => {
    if (!lastComparedPair.one || !lastComparedPair.two) return;
    if (!playerOne || !selectedPlayer) {
      setComparedOnce(false);
      return;
    }
    if (String(lastComparedPair.one) !== String(playerOne.player_id) || String(lastComparedPair.two) !== String(selectedPlayer.player_id)) {
      setComparedOnce(false);
      setLastComparedPair({});
      setPlayerOneStats(null);
      setPlayerTwoStats(null);
    }
  }, [playerOne, selectedPlayer]);

  

  // Clear preloaded stats when scope changes so we don't show wrong-scope data
  useEffect(() => {
    setPlayerOneStats(null);
    setPlayerTwoStats(null);
  }, [statScope]);

 

  function compareColor(
    one: number,
    two: number,
    lowerIsBetter = false
  ) {
    // Theme colors so the numbers stay readable in dark mode too.
    const better = th.successSoft, worse = th.dangerSoft, even = th.surfaceMuted;
    if (one === two)
      return [even, even];

    if (lowerIsBetter) {
      return one < two
        ? [better, worse]
        : [worse, better];
    }

    return one > two
      ? [better, worse]
      : [worse, better];
  }

  function formatNumber(value: any) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '0';
    if (Number.isInteger(n)) return String(n);
    // If value is precise to a single tenth (e.g. x.5), show one decimal
    const tenth = Math.round(n * 10) / 10;
    if (Math.abs(n - tenth) < 1e-9) return tenth.toFixed(1);
    return (Math.round(n * 100) / 100).toFixed(2);
  }

  function statRows(position: string) {
    switch (position) {
      case "QB":
        return [
          ["Passing Yards", "passing_yards"],
          ["Passing TD", "passing_tds"],
          ["Interceptions", "passing_interceptions", true],
          ["Completion %", "completion_pct"],
          ["Completions", "completions"],
          ["Attempts", "attempts"],
          ["Rush Yards", "rushing_yards"],
          ["Rush TD", "rushing_tds"],
        ];

      case "RB":
        return [
          ["Carries", "carries"],
          ["Rush Yards", "rushing_yards"],
          ["Rush TD", "rushing_tds"],
          ["Receptions", "receptions"],
          ["Receiving Yards", "receiving_yards"],
          ["Receiving TD", "receiving_tds"],
        ];

      case "WR":
      case "TE":
        return [
          ["Targets", "targets"],
          ["Receptions", "receptions"],
          ["Receiving Yards", "receiving_yards"],
          ["Receiving TD", "receiving_tds"],
        ];

      case "K":
        return [
          ["FG Made", "fg_made"],
          ["FG Attempted", "fg_att"],
          ["XP Made", "pat_made"],
        ];

      default:
        // For individual defensive positions, omit fantasy points row per user preference.
        const rows: any[] = [
          ["Solo Tackles", "def_tackles_solo"],
          ["Assists", "def_tackles_with_assist"],
          ["Sacks", "def_sacks"],
          ["Interceptions", "def_interceptions"],
          ["Forced Fumbles", "def_fumbles_forced"],
          ["Fumbles Rec", "fumbles_recovered"],
        ];

        // omit fantasy points row to avoid duplicate final row

        return rows;
    }
  }
  // header rows depend on whether we're viewing a single week or a season
  // Note: remove the top-level Fantasy Points row so it doesn't appear above the
  // main stats list. Fantasy points will be shown in the stats area as requested.
  const headerRows = viewMode === 'week'
    ? [['Played', 'played'], ['Injury Status', 'injury_status'], ['Fantasy Points', 'fantasy_points_ppr']]
    : [['Games', 'games'], ['Fantasy Points', 'fantasy_points_ppr']];

  // When both compared players are individual defensive positions, omit fantasy points
  const bothDefensive = isIndividualDefensivePosition((playerOne || {}).position) && isIndividualDefensivePosition((selectedPlayer || {}).position);
  const headerRowsFiltered = (headerRows as any).filter((r: any) => {
    if (bothDefensive && String(r[1]) === 'fantasy_points_ppr') return false;
    return true;
  });

  const renderSlot = (slot: 'one' | 'two', p: any, onRemove: () => void) => {
    const active = activeSlot === slot;
    const hue = p ? getPositionColor(p.position) : th.primary;
    return (
      <TouchableOpacity
        style={[styles.playerCard, !p && styles.playerCardEmpty, active && styles.playerCardActive]}
        activeOpacity={0.85}
        onPress={() => setActiveSlot(slot)}
        accessibilityRole="button"
        accessibilityLabel={p ? `Change ${p.full_name}` : `Add the ${slot === 'one' ? 'first' : 'second'} player`}
      >
        {p ? (
          <>
            <Image source={{ uri: getHeadshot(p) }} style={[styles.headshot, { borderColor: hue }]} />
            <Text style={styles.playerName} numberOfLines={1}>{p.full_name}</Text>
            <View style={styles.playerMeta}>
              <View style={[styles.posPill, { backgroundColor: hue }]}><Text style={styles.posPillText}>{p.position}</Text></View>
              <Text style={styles.playerInfo}>{p.team || 'Free agent'}</Text>
            </View>
            <TouchableOpacity style={styles.removeBtn} onPress={onRemove} accessibilityLabel={`Remove ${p.full_name}`}>
              <Ionicons name="close" size={15} color={th.textMuted} />
            </TouchableOpacity>
          </>
        ) : (
          <>
            <View style={styles.emptyCircle}>
              <Ionicons name="person-add-outline" size={26} color={th.primary} />
            </View>
            <Text style={styles.playerName}>{active ? 'Search below' : 'Add a player'}</Text>
            <Text style={styles.playerInfo}>{active ? 'Type a name to pick' : 'Tap to search'}</Text>
          </>
        )}
      </TouchableOpacity>
    );
  };
  const nameOne = playerOne?.full_name ?? '';
  const nameTwo = selectedPlayer?.full_name ?? '';

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 32 }}>

      <View style={styles.header}>
        <Text style={styles.subtitle}>Pick two players from the same position to see their stats side by side.</Text>
      </View>

      {/* Head-to-head slots, same look as the Compare panel on Home */}
      <View style={styles.playerRow}>
        {renderSlot('one', playerOne, () => { setPlayerOne(null); setPlayerOneStats(null); if (activeSlot === 'one') setActiveSlot(null); })}
        <View style={styles.vs} pointerEvents="none"><Text style={styles.vsText}>vs</Text></View>
        {renderSlot('two', selectedPlayer, () => { setSelectedPlayer(null); setPlayerTwoStats(null); if (activeSlot === 'two') setActiveSlot(null); })}
      </View>

      {/* Comparing starts automatically once both players are picked */}
      <View style={{ paddingHorizontal: 20, marginTop: 12, alignItems: 'center' }}>
        {incompatible ? (
          <Text style={{ color: th.danger, fontWeight: '700', textAlign: 'center' }}>
            These players can't be compared: pick two from the same position group (QB, RB, WR/TE, K, DEF, DL, LB, DB).
          </Text>
        ) : comparing ? (
          <Text style={{ color: th.textMuted, fontWeight: '700' }}>Comparing…</Text>
        ) : !playerOne || !selectedPlayer ? (
          <Text style={{ color: th.textMuted, fontSize: 13 }}>{!playerOne && !selectedPlayer ? 'Tap a box to add the first player.' : 'Now add the second player.'}</Text>
        ) : null}
      </View>

      {/* Which games to count */}
      <View style={styles.segmentWrap}>
      <View style={styles.segment}>
        {([
          ['regular', 'Regular'],
          ['post', 'Playoffs'],
          ['all', 'Both'],
          ['week', 'One week'],
        ] as const).map(([k, label]) => {
          const on = k === 'week' ? viewMode === 'week' : viewMode !== 'week' && statScope === k;
          return (
            <TouchableOpacity
              key={k}
              style={[styles.segmentBtn, on && styles.segmentBtnOn]}
              onPress={() => { if (k === 'week') setViewMode('week'); else { setStatScope(k); setViewMode('season'); } }}
            >
              <Text style={[styles.segmentText, on && styles.segmentTextOn]} numberOfLines={1}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      </View>

      {/* Search */}
      <View style={styles.searchSection}>
        {activeSlot !== null && (
          <SearchBarAndFilter
            players={allPlayers.reduce((acc: any, p: any) => { acc[String(p.player_id)] = p; return acc; }, {})}
            onSelect={(item) => {
              // enforce compare compatibility
              const targetSlot = activeSlot ? activeSlot : (!playerOne ? 'one' : 'two');
              if (targetSlot === 'one' && selectedPlayer) {
                if (!canCompare(item.position, selectedPlayer.position)) {
                  Alert.alert('Cannot compare', 'Players must be of the same position group.');
                  return;
                }
              }
              if (targetSlot === 'two' && playerOne) {
                if (!canCompare(playerOne.position, item.position)) {
                  Alert.alert('Cannot compare', 'Players must be of the same position group.');
                  return;
                }
              }
              if (targetSlot === 'one') setPlayerOne(item);
              else setSelectedPlayer(item);
              setActiveSlot(null);
            }}
          />
        )}
      </View>

      

      {viewMode === "week" && (

        <ScrollView

          horizontal

          showsHorizontalScrollIndicator={false}

          style={styles.weekSelector}

        >

          {Array.from({ length: 22 }, (_, i) => i + 1).map((week) => (

            <TouchableOpacity

              key={week}

              style={[
                styles.weekButton,
                selectedWeek === week && styles.weekButtonActive,
              ]}

              onPress={() => setSelectedWeek(week)}

            >

              <Text
                style={[
                  styles.weekText,
                  selectedWeek === week && styles.weekTextActive,
                ]}
              >
                {week}
              </Text>

            </TouchableOpacity>

          ))}

        </ScrollView>

      )}

      {/* Comparison */}

      {selectedPlayer && (

        <View style={styles.statsContainer}>

          {(loadingStatsOne || loadingStatsTwo) ? (
            <View style={styles.statsLoading}>
              <ActivityIndicator size="large" color={th.primary} />
              <Text style={styles.loadingText}>Loading stats…</Text>
            </View>
          ) : (playerOneStats && playerTwoStats) ? (

            <View style={styles.statList}>
              <View style={styles.colHead}>
                <Text style={[styles.colHeadName, { textAlign: 'left' }]} numberOfLines={1}>{nameOne}</Text>
                <Text style={[styles.colHeadName, { textAlign: 'right' }]} numberOfLines={1}>{nameTwo}</Text>
              </View>

              {/* Games + per-position stat comparison rows */}
              {(() => {
                const leftPos = (playerOne || player || {}).position || '';
                const rightPos = (selectedPlayer || {}).position || '';
                return ([].concat(headerRowsFiltered as any).concat(statRows((playerOne || player || {}).position || '') as any)).map((row) => {
                const [label, key, lowerIsBetter] = row as any;
                const oneVal = Number(playerOneStats[key] || 0);
                const twoVal = Number(playerTwoStats[key] || 0);
                // Disable comparison coloring only for injury status rows
                const neutralColors: [string, string] = [th.surfaceMuted, th.surfaceMuted];
                let [leftColor, rightColor] = (key === 'injury_status')
                  ? neutralColors
                  : compareColor(oneVal, twoVal, !!lowerIsBetter);
                // compute completion percentage when needed
                const oneComp = Number(playerOneStats.completions || 0);
                const oneAtt = Number(playerOneStats.attempts || 0);
                const onePct = oneAtt > 0 ? (oneComp / oneAtt) * 100 : 0;
                const twoComp = Number(playerTwoStats.completions || 0);
                const twoAtt = Number(playerTwoStats.attempts || 0);
                const twoPct = twoAtt > 0 ? (twoComp / twoAtt) * 100 : 0;
                // For completion percentage, re-evaluate colors based on pct
                if (key === 'completion_pct') {
                  const colors = compareColor(Math.round(onePct * 10) / 10, Math.round(twoPct * 10) / 10, false);
                  leftColor = colors[0];
                  rightColor = colors[1];
                }
                return (
                  <React.Fragment key={key}>
                  <View style={styles.statCard}>
                    <Text style={styles.statTitle}>{label}</Text>
                    <View style={styles.compareRow}>
                      <View style={[styles.valueBox, { backgroundColor: leftColor }]}> 
                        {key === 'injury_status' ? (
                          <Text style={styles.valueText}>{(String(playerOneStats[key]) || '').toLowerCase().trim() === 'played' ? 'No Injury' : (String(playerOneStats[key]) ? String(playerOneStats[key]) : 'Not Injured')}</Text>
                        ) : key === 'played' ? (
                          <Text style={styles.valueText}>{playerOneStats.played ? 'Yes' : 'No'}</Text>
                        ) : key === 'completion_pct' ? (
                          <Text style={styles.valueText}>{(Math.round(onePct * 10) / 10).toFixed(1)}%</Text>
                        ) : (
                          <Text style={styles.valueText}>{formatNumber(oneVal)}</Text>
                        )}
                      </View>
                      
                      <View style={[styles.valueBox, { backgroundColor: rightColor }]}> 
                        {key === 'injury_status' ? (
                          <Text style={styles.valueText}>{(String(playerTwoStats[key]) || '').toLowerCase().trim() === 'played' ? 'No Injury' : (String(playerTwoStats[key]) ? String(playerTwoStats[key]) : 'Not Injured')}</Text>
                        ) : key === 'played' ? (
                          <Text style={styles.valueText}>{playerTwoStats.played ? 'Yes' : 'No'}</Text>
                        ) : key === 'completion_pct' ? (
                          <Text style={styles.valueText}>{(Math.round(twoPct * 10) / 10).toFixed(1)}%</Text>
                        ) : (
                          <Text style={styles.valueText}>{formatNumber(twoVal)}</Text>
                        )}
                      </View>
                    </View>
                  </View>
                  {key === 'fantasy_points_ppr' && (String(leftPos).toUpperCase() === 'K' || String(rightPos).toUpperCase() === 'K') ? (
                    <View style={styles.statCard}>
                      <Text style={styles.statTitle}>FG %</Text>
                      <View style={styles.compareRow}>
                        {(() => {
                          const oneMade = Number(playerOneStats.fg_made || 0);
                          const oneAtt = Number(playerOneStats.fg_att || 0) || 0;
                          const twoMade = Number(playerTwoStats.fg_made || 0);
                          const twoAtt = Number(playerTwoStats.fg_att || 0) || 0;
                          const onePct = oneAtt > 0 ? (oneMade / oneAtt) * 100 : 0;
                          const twoPct = twoAtt > 0 ? (twoMade / twoAtt) * 100 : 0;
                          const colors = compareColor(onePct, twoPct, false);
                          return (
                            <>
                              <View style={[styles.valueBox, { backgroundColor: colors[0] }]}> 
                                <Text style={styles.valueText}>{oneAtt > 0 ? `${formatNumber(onePct)}%` : '0%'}</Text>
                              </View>
                              <View style={[styles.valueBox, { backgroundColor: colors[1] }]}> 
                                <Text style={styles.valueText}>{twoAtt > 0 ? `${formatNumber(twoPct)}%` : '0%'}</Text>
                              </View>
                            </>
                          );
                        })()}
                      </View>
                    </View>
                  ) : null}
                  {key === 'pat_made' && (String(leftPos).toUpperCase() === 'K' || String(rightPos).toUpperCase() === 'K') ? (
                    <>
                      <View style={styles.statCard}>
                        <Text style={styles.statTitle}>XP Attempted</Text>
                        <View style={styles.compareRow}>
                          <View style={[styles.valueBox, { backgroundColor: compareColor(Number(playerOneStats.pat_att || 0), Number(playerTwoStats.pat_att || 0))[0] }]}> 
                            <Text style={styles.valueText}>{formatNumber(Number(playerOneStats.pat_att || 0))}</Text>
                          </View>
                          <View style={[styles.valueBox, { backgroundColor: compareColor(Number(playerOneStats.pat_att || 0), Number(playerTwoStats.pat_att || 0))[1] }]}> 
                            <Text style={styles.valueText}>{formatNumber(Number(playerTwoStats.pat_att || 0))}</Text>
                          </View>
                        </View>
                      </View>
                    </>
                  ) : null}

                  {key === 'fg_att' && (String(leftPos).toUpperCase() === 'K' || String(rightPos).toUpperCase() === 'K') ? (
                    <View style={styles.statCard}>
                      <Text style={styles.statTitle}>XP %</Text>
                      <View style={styles.compareRow}>
                        {(() => {
                          const oneMade = Number(playerOneStats.pat_made || 0);
                          const oneAtt = Number(playerOneStats.pat_att || 0) || 0;
                          const twoMade = Number(playerTwoStats.pat_made || 0);
                          const twoAtt = Number(playerTwoStats.pat_att || 0) || 0;
                          const onePct = oneAtt > 0 ? (oneMade / oneAtt) * 100 : 0;
                          const twoPct = twoAtt > 0 ? (twoMade / twoAtt) * 100 : 0;
                          const colors = compareColor(onePct, twoPct, false);
                          return (
                            <>
                              <View style={[styles.valueBox, { backgroundColor: colors[0] }]}> 
                                <Text style={styles.valueText}>{oneAtt > 0 ? `${formatNumber(onePct)}%` : '0%'}</Text>
                              </View>
                              <View style={[styles.valueBox, { backgroundColor: colors[1] }]}> 
                                <Text style={styles.valueText}>{twoAtt > 0 ? `${formatNumber(twoPct)}%` : '0%'}</Text>
                              </View>
                            </>
                          );
                        })()}
                      </View>
                    </View>
                  ) : null}
                  </React.Fragment>
                );
                });
              })()}

              </View>

          ) : null}

        </View>

      )}


    </ScrollView>
  );

}

const makeStyles = (th: Palette) => ({
  playerCardEmpty: { borderStyle: 'dashed', borderColor: th.primary, backgroundColor: th.surface },
  playerCardActive: { borderStyle: 'solid', borderColor: th.primary, backgroundColor: th.primarySoft },
  playerMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  posPill: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
  posPillText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  vs: { position: 'absolute', left: '50%', marginLeft: -17, width: 34, height: 34, borderRadius: 17, backgroundColor: th.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: th.background, zIndex: 2 },
  vsText: { color: th.onPrimary, fontWeight: '900', fontSize: 12 },
  segmentWrap: { paddingHorizontal: 16, marginTop: 12, alignItems: 'center' },
  segment: { flexDirection: 'row', padding: 3, borderRadius: radius.pill, backgroundColor: th.surfaceMuted, alignSelf: 'center', maxWidth: 520, width: '100%' },
  segmentBtn: { flex: 1, paddingVertical: 8, paddingHorizontal: 6, borderRadius: radius.pill, alignItems: 'center' },
  segmentBtnOn: { backgroundColor: th.surface, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  segmentText: { fontSize: 13, fontWeight: '700', color: th.textMuted },
  segmentTextOn: { color: th.text },
  statList: { borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: th.border, backgroundColor: th.surface },
  colHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, backgroundColor: th.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: th.border },
  colHeadName: { flex: 1, fontSize: 14, fontWeight: '800', color: th.text },

  container: { flex: 1, backgroundColor: th.background },

  header: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 },

  title: {
    fontSize: 30,
    fontWeight: "800",
    color: th.text,
  },

  subtitle: { fontSize: 14, color: th.textMuted, lineHeight: 20 },

  playerRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, marginTop: 12, gap: 10 },

  playerCard: { flex: 1, minWidth: 0, backgroundColor: th.surface, borderRadius: radius.lg, paddingVertical: 18, paddingHorizontal: 12, alignItems: 'center', borderWidth: 1.5, borderColor: th.border },

  headshot: { width: 72, height: 72, borderRadius: 36, marginBottom: 10, borderWidth: 2, backgroundColor: th.surfaceMuted },

  emptyCircle: { width: 72, height: 72, borderRadius: 36, backgroundColor: th.primarySoft, justifyContent: 'center', alignItems: 'center', marginBottom: 10 },

  emptyCircleText: {
    fontSize: 38,
    fontWeight: "700",
    color: th.textSubtle,
  },

  playerName: { fontSize: 16, fontWeight: '800', textAlign: 'center', color: th.text, maxWidth: '100%' },

  playerInfo: { color: th.textMuted, fontSize: 13, marginTop: 2 },

  searchSection: {
    paddingHorizontal: 20,
    marginTop: 22,
  },

  searchInput: { color: th.text,
    backgroundColor: th.background,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    borderWidth: 1,
    borderColor: th.border,
  },

  searchResults: {
    marginTop: 10,
    maxHeight: 280,
    borderRadius: 12,
    backgroundColor: th.surface,
    borderWidth: 1,
    borderColor: th.border,
  },

  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: th.border,
  },

  searchHeadshot: {
    width: 42,
    height: 42,
    borderRadius: 21,
    marginRight: 12,
  },

  searchName: {
    fontSize: 15,
    fontWeight: "700",
    color: th.text,
  },

  searchTeam: {
    color: th.textMuted,
    marginTop: 2,
    fontSize: 13,
  },

  toggleRow: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 20,
    gap: 10,
  },

  toggleButton: { backgroundColor: th.surfaceMuted, paddingVertical: 10, paddingHorizontal: 22, borderRadius: 20 },

  toggleActive: {
    backgroundColor: th.primary,
  },

  toggleText: {
    fontWeight: "700",
    color: th.textMuted,
  },

  toggleTextActive: {
    color: "#ffffff",
  },

  weekSelector: {
    marginTop: 18,
    paddingLeft: 15,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginTop: 12,
    marginBottom: 8,
  },

  summaryColumn: {
    width: '32%',
    backgroundColor: th.background,
    borderRadius: 8,
    padding: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: th.border,
  },

  summaryLabel: {
    fontSize: 12,
    color: th.textMuted,
  },

  summaryValue: {
    marginTop: 6,
    fontSize: 16,
    fontWeight: '700',
    color: th.text,
  },

  weekButton: {
    backgroundColor: th.primarySoft,
    marginRight: 8,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },

  weekButtonActive: {
    backgroundColor: th.primary,
  },

  weekText: {
    fontWeight: "700",
    color: th.primary,
  },

  weekTextActive: {
    color: "#ffffff",
  },

  statsContainer: { paddingHorizontal: 16, marginTop: 16, paddingBottom: 24 },

  statsLoading: {
    height: 220,
    alignItems: "center",
    justifyContent: "center",
  },

  loadingText: {
    marginTop: 8,
    color: th.textMuted,
  },

  gamesText: {
    marginTop: 6,
    color: th.textMuted,
    fontSize: 13,
  },

  statCard: { backgroundColor: th.surface, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: th.border },

  statTitle: { fontSize: 12, fontWeight: '700', marginBottom: 6, color: th.textMuted, textAlign: 'center' },

  compareRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },

  valueBox: { flex: 1, borderRadius: 8, paddingVertical: 6, alignItems: 'center', overflow: 'hidden' },

  valueText: { fontSize: 17, fontWeight: '800', color: th.text, fontVariant: ['tabular-nums'] },

  progressBar: {
    height: 8,
    borderRadius: 6,
    backgroundColor: th.primary,
    alignSelf: "flex-start",
  },

  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 70,
    paddingHorizontal: 30,
  },

  emptyTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: th.text,
  },

  emptySubtitle: {
    marginTop: 8,
    fontSize: 15,
    textAlign: "center",
    color: th.textMuted,
  },

  hint: {
    marginTop: 8,
    fontSize: 13,
    color: th.textMuted,
  },

  removeBtn: { position: 'absolute', top: 8, right: 8, width: 28, height: 28, borderRadius: 14, backgroundColor: th.surfaceMuted, alignItems: 'center', justifyContent: 'center' },

  removeText: {
    color: th.textMuted,
    fontSize: 14,
    fontWeight: '700',
  },

});