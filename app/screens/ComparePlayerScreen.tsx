import React, { useEffect, useMemo, useState } from "react";
import { usePageColumn } from '../components/PageColumn';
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
import { display, getPositionColor, numeric, radius, shade, teamSheen, type Palette } from '../theme';
import { teamColor, textOn } from '../services/following';
import { buildTape, tapeVerdict, type TapeRow } from '../services/compareTape';
import { Ionicons } from '../components/Icon';

type NavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  "ComparePlayer"
>;

export default function ComparePlayerScreen({ route }: any) {
  const pageColumn = usePageColumn();
  const { colors: th, isDark } = useTheme();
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

  // Each player's team color; a second player on a same-colored team switches to the accent.
  const jerseyOne = teamColor(playerOne?.team, getPositionColor(playerOne?.position));
  const jerseyTwoRaw = teamColor(selectedPlayer?.team, getPositionColor(selectedPlayer?.position));
  const jerseyTwo = jerseyTwoRaw.toLowerCase() === jerseyOne.toLowerCase() ? th.primary : jerseyTwoRaw;
  // Bars sit on the dark navy card in dark mode: lift dark team colors so they read.
  const barOf = (c: string) => (isDark ? shade(c, 0.3) : c);

  const renderSlot = (slot: 'one' | 'two', p: any, onRemove: () => void) => {
    const active = activeSlot === slot;
    const jersey = slot === 'one' ? jerseyOne : jerseyTwo;
    const ink = textOn(jersey) === 'light' ? '#ffffff' : '#0b1020';
    const inkSoft = ink === '#ffffff' ? 'rgba(255,255,255,0.78)' : 'rgba(11,16,32,0.72)';
    return (
      <TouchableOpacity
        style={[
          styles.playerCard,
          p ? [styles.jersey, { backgroundColor: jersey }] : styles.playerCardEmpty,
          active && (p ? styles.jerseyActive : styles.playerCardActive),
        ]}
        activeOpacity={0.88}
        onPress={() => setActiveSlot(slot)}
        accessibilityRole="button"
        accessibilityLabel={p ? `Change ${p.full_name}` : `Add the ${slot === 'one' ? 'first' : 'second'} player`}
      >
        {p ? (
          <>
            <Text style={[styles.jerseyTeam, { color: ink }]} aria-hidden>{p.team || 'FA'}</Text>
            <Image source={{ uri: getHeadshot(p) }} style={styles.headshot} />
            <Text style={[styles.playerName, styles.jerseyName, { color: ink }]} numberOfLines={1}>{p.full_name}</Text>
            <View style={styles.playerMeta}>
              <View style={[styles.posPill, { backgroundColor: getPositionColor(p.position) }]}><Text style={styles.posPillText}>{p.position}</Text></View>
              <Text style={[styles.playerInfo, { color: inkSoft, marginTop: 0 }]}>{p.team || 'Free agent'}</Text>
            </View>
            <TouchableOpacity style={styles.removeBtn} onPress={onRemove} accessibilityLabel={`Remove ${p.full_name}`}>
              <Ionicons name="close" size={15} color="#ffffff" />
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

  const renderTape = (rows: TapeRow[]) => {
    const v = tapeVerdict(rows, viewMode === 'week');
    const lastOne = String(playerOne?.full_name ?? '').split(' ').slice(-1)[0];
    const lastTwo = String(selectedPlayer?.full_name ?? '').split(' ').slice(-1)[0];
    const leader = v.one === v.two ? null : v.one > v.two ? 'one' : 'two';
    const leaderName = leader === 'one' ? playerOne?.full_name : leader === 'two' ? selectedPlayer?.full_name : null;
    return (
      <View style={styles.statList}>
        {/* Scoreboard: categories won */}
        <View style={styles.board} accessibilityRole="summary" accessibilityLabel={`${playerOne?.full_name} wins ${v.one}, ${selectedPlayer?.full_name} wins ${v.two} of ${v.total} categories`}>
          <View style={[styles.boardSide, { backgroundColor: jerseyOne }, leader === 'two' && styles.boardSideDim]}>
            <Text style={[styles.boardName, { color: textOn(jerseyOne) === 'light' ? '#fff' : '#0b1020' }]} numberOfLines={1}>{lastOne}</Text>
            <Text style={[styles.boardScore, { color: textOn(jerseyOne) === 'light' ? '#fff' : '#0b1020' }]}>{v.one}</Text>
          </View>
          <View style={styles.boardMid}>
            <Text style={styles.boardMidText}>{v.total}</Text>
            <Text style={styles.boardMidLabel}>stats</Text>
          </View>
          <View style={[styles.boardSide, styles.boardSideRight, { backgroundColor: jerseyTwo }, leader === 'one' && styles.boardSideDim]}>
            <Text style={[styles.boardScore, { color: textOn(jerseyTwo) === 'light' ? '#fff' : '#0b1020' }]}>{v.two}</Text>
            <Text style={[styles.boardName, { color: textOn(jerseyTwo) === 'light' ? '#fff' : '#0b1020', textAlign: 'right' }]} numberOfLines={1}>{lastTwo}</Text>
          </View>
        </View>
        <Text style={styles.boardCaption}>
          {leaderName ? `${leaderName} wins ${Math.max(v.one, v.two)} of ${v.total} stats` : `Dead even: ${v.one} stats each`}
          {v.ppgOne != null && v.ppgTwo != null ? `  ·  ${v.ppgOne.toFixed(1)} vs ${v.ppgTwo.toFixed(1)} pts per game` : ''}
        </Text>

        {rows.map(r => {
          const w = r.neutral ? null : r.winner;
          const max = Math.max(Math.abs(r.one), Math.abs(r.two)) || 1;
          const pct = (n: number) => `${Math.max(4, Math.round((Math.abs(n) / max) * 100))}%` as any;
          return (
            <View key={r.key} style={styles.tapeRow} accessibilityLabel={`${r.label}: ${r.oneText} to ${r.twoText}`}>
              <View style={styles.tapeTop}>
                <View style={styles.tapeValWrap}>
                  {w === 'one' && <View style={[styles.winDot, { backgroundColor: barOf(jerseyOne) }]} />}
                  <Text style={[styles.tapeVal, w === 'two' && styles.tapeValLose]} numberOfLines={1}>{r.oneText}</Text>
                </View>
                <Text style={styles.tapeLabel} numberOfLines={1}>{r.label}</Text>
                <View style={[styles.tapeValWrap, { justifyContent: 'flex-end' }]}>
                  <Text style={[styles.tapeVal, { textAlign: 'right' }, w === 'one' && styles.tapeValLose]} numberOfLines={1}>{r.twoText}</Text>
                  {w === 'two' && <View style={[styles.winDot, { backgroundColor: barOf(jerseyTwo) }]} />}
                </View>
              </View>
              {!r.neutral && (
                <View style={styles.tapeBars} aria-hidden>
                  <View style={[styles.track, { alignItems: 'flex-end' }]}>
                    <View style={[styles.fill, styles.fillLeft, { width: pct(r.one), backgroundColor: barOf(jerseyOne) }, w === 'two' && styles.fillLose]} />
                  </View>
                  <View style={styles.trackGap} />
                  <View style={styles.track}>
                    <View style={[styles.fill, styles.fillRight, { width: pct(r.two), backgroundColor: barOf(jerseyTwo) }, w === 'one' && styles.fillLose]} />
                  </View>
                </View>
              )}
            </View>
          );
        })}
      </View>
    );
  };
  const nameOne = playerOne?.full_name ?? '';
  const nameTwo = selectedPlayer?.full_name ?? '';

  return (
    <ScrollView style={styles.container} contentContainerStyle={[pageColumn, { paddingBottom: 32 }]}>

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

            renderTape(buildTape({
              header: headerRowsFiltered as any,
              stats: statRows((playerOne || player || {}).position || '') as any,
              one: playerOneStats,
              two: playerTwoStats,
              kicker: [playerOne?.position, selectedPlayer?.position].some(p => String(p).toUpperCase() === 'K'),
            }))

          ) : null}

        </View>

      )}


    </ScrollView>
  );

}

const makeStyles = (th: Palette) => ({
  jersey: { ...teamSheen, borderWidth: 0, paddingTop: 22, overflow: 'hidden', boxShadow: `0px 10px 24px ${th.shadowColor}` },
  jerseyActive: { borderWidth: 2, borderColor: th.primary },
  jerseyTeam: { ...display, position: 'absolute', left: 12, top: 4, fontSize: 56, opacity: 0.16, letterSpacing: 2 },
  jerseyName: { ...display, fontSize: 26, letterSpacing: 0.8, fontWeight: '400' },
  board: { flexDirection: 'row', alignItems: 'stretch', margin: 12, marginBottom: 6, borderRadius: 18, overflow: 'hidden', backgroundColor: th.surfaceMuted },
  boardSide: { ...teamSheen, borderWidth: 0, flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 14, paddingVertical: 8, minWidth: 0 },
  boardSideRight: {},
  boardSideDim: { opacity: 0.55 },
  boardName: { ...display, fontSize: 22, flexShrink: 1 },
  boardScore: { ...display, ...numeric, fontSize: 52, lineHeight: 56 },
  boardMid: { width: 64, alignItems: 'center', justifyContent: 'center', backgroundColor: th.surfaceRaised },
  boardMidText: { ...display, fontSize: 26, color: th.text, lineHeight: 28 },
  boardMidLabel: { fontSize: 11, fontWeight: '700', color: th.textMuted },
  boardCaption: { textAlign: 'center', fontSize: 13, fontWeight: '600', color: th.textMuted, paddingHorizontal: 16, paddingBottom: 10 },
  tapeRow: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: th.border },
  tapeTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tapeValWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  tapeVal: { ...display, ...numeric, fontSize: 30, lineHeight: 32, color: th.text, flexShrink: 1 },
  tapeValLose: { color: th.textSubtle },
  tapeLabel: { fontSize: 12, fontWeight: '800', color: th.textMuted, textAlign: 'center', flexShrink: 0, maxWidth: '40%' },
  winDot: { width: 8, height: 8, borderRadius: 4 },
  tapeBars: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  track: { flex: 1, height: 10, borderRadius: 5, backgroundColor: th.surfaceMuted, overflow: 'hidden' },
  trackGap: { width: 4 },
  fill: { height: '100%' },
  fillLeft: { borderTopLeftRadius: 5, borderBottomLeftRadius: 5 },
  fillRight: { borderTopRightRadius: 5, borderBottomRightRadius: 5 },
  fillLose: { opacity: 0.35 },
  playerCardEmpty: { borderStyle: 'dashed', borderColor: th.primary, backgroundColor: th.surface },
  playerCardActive: { borderStyle: 'solid', borderColor: th.primary, backgroundColor: th.primarySoft },
  playerMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  posPill: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
  posPillText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  vs: { position: 'absolute', left: '50%', marginLeft: -21, width: 42, height: 42, borderRadius: 12, transform: [{ rotate: '-8deg' }], backgroundColor: th.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: th.background, zIndex: 2 },
  vsText: { ...display, color: th.onPrimary, fontSize: 22 },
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

  headshot: { width: 84, height: 84, borderRadius: 42, marginBottom: 8, borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)', backgroundColor: 'rgba(255,255,255,0.18)' },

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

  removeBtn: { position: 'absolute', top: 8, right: 8, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.28)', alignItems: 'center', justifyContent: 'center' },

  removeText: {
    color: th.textMuted,
    fontSize: 14,
    fontWeight: '700',
  },

});