import React, { useEffect, useMemo, useState } from 'react';
import { usePageColumn } from '../components/PageColumn';
import { View, Text, StyleSheet, Image, ScrollView, TouchableOpacity } from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../AppNavigator';
import { getPlayersFromGithub } from '../services/sleeperAPI';

import { useTheme, useLooseThemedStyles } from '../context/ThemeContext';
import { teamSheen, display, positionChip, readableOn, shadowFor, type Palette } from '../theme';
import { NFL_TEAM_INFO, teamColor } from '../services/following';

type NavProp = NativeStackNavigationProp<RootStackParamList, 'DefenseRoster'>;
type DefenseRosterRouteProp = RouteProp<RootStackParamList, 'DefenseRoster'>;

const DEFENSE_POSITION_ORDER = ['DL', 'DE', 'DT', 'EDGE', 'LB', 'ILB', 'OLB', 'CB', 'DB', 'S', 'SS', 'FS'];

const normalizeTeam = (value?: string) => {
  const team = String(value || '').toUpperCase().trim();
  const aliases: Record<string, string> = {
    WSH: 'WAS',
    JAC: 'JAX',
    LA: 'LAR',
  };
  return aliases[team] || team;
};

const isIndividualDefensivePosition = (position?: string) => {
  const pos = String(position || '').toUpperCase().trim();
  return ['DL', 'DE', 'DT', 'EDGE', 'LB', 'ILB', 'OLB', 'CB', 'DB', 'S', 'SS', 'FS'].includes(pos);
};

const getPositionSortRank = (position?: string) => {
  const pos = String(position || '').toUpperCase().trim();
  const index = DEFENSE_POSITION_ORDER.indexOf(pos);
  return index === -1 ? 999 : index;
};

const getHeadshotUrl = (player: any) => {
  if (player?.espn_id) {
    return `https://a.espncdn.com/i/headshots/nfl/players/full/${player.espn_id}.png`;
  }
  if (player?.player_id) {
    return `https://sleepercdn.com/content/nfl/players/thumb/${player.player_id}.jpg`;
  }
  return 'https://upload.wikimedia.org/wikipedia/commons/1/14/No_Image_Available.jpg';
};

export default function DefenseRosterScreen() {
  const pageColumn = usePageColumn();
  const { colors: th, isDark } = useTheme();
  const styles = useLooseThemedStyles(makeStyles);
  const navigation = useNavigation<NavProp>();
  const route = useRoute<DefenseRosterRouteProp>();
  const { team, week } = route.params;

  const [allPlayersById, setAllPlayersById] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadRoster = async () => {
      setLoading(true);
      try {
        const allPlayers = await getPlayersFromGithub();
        setAllPlayersById(allPlayers || {});
      } catch (err) {
        console.error('Error loading defense roster players:', err);
        setAllPlayersById({});
      } finally {
        setLoading(false);
      }
    };

    loadRoster();
  }, []);

  const groupedRoster = useMemo(() => {
    const defTeam = normalizeTeam(team);
    const playersForTeam = Object.entries(allPlayersById || {})
      .map(([id, p]: [string, any]) => ({ ...p, player_id: id }))
      .filter((p: any) => {
        const pos = String(p?.position_for_FFHelper || p?.position || p?.position_listed_on_sleeper || '').toUpperCase().trim();
        return normalizeTeam(p?.team) === defTeam && isIndividualDefensivePosition(pos);
      })
      .sort((a: any, b: any) => {
        const posA = String(a?.position_for_FFHelper || a?.position || a?.position_listed_on_sleeper || '').toUpperCase().trim();
        const posB = String(b?.position_for_FFHelper || b?.position || b?.position_listed_on_sleeper || '').toUpperCase().trim();
        const posRank = getPositionSortRank(posA) - getPositionSortRank(posB);
        if (posRank !== 0) return posRank;

        const depthA = Number(a?.depth_chart_order);
        const depthB = Number(b?.depth_chart_order);
        const safeDepthA = Number.isFinite(depthA) ? depthA : 999;
        const safeDepthB = Number.isFinite(depthB) ? depthB : 999;
        if (safeDepthA !== safeDepthB) return safeDepthA - safeDepthB;

        return String(a?.full_name || '').localeCompare(String(b?.full_name || ''));
      });

    const grouped = new Map<string, any[]>();
    playersForTeam.forEach((p: any) => {
      const pos = String(p?.position_for_FFHelper || p?.position || p?.position_listed_on_sleeper || '').toUpperCase().trim() || 'OTHER';
      if (!grouped.has(pos)) grouped.set(pos, []);
      grouped.get(pos)!.push(p);
    });

    return Array.from(grouped.entries()).sort((a, b) => getPositionSortRank(a[0]) - getPositionSortRank(b[0]));
  }, [allPlayersById, team]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={[pageColumn, styles.content]}>
      {/* Team-color banner, like the Team page */}
      <View style={[styles.hero, { backgroundColor: teamColor(team, th.primary) }]}>
        <Text style={[styles.heroCity, { color: readableOn(teamColor(team, th.primary)) }]}>{NFL_TEAM_INFO[team]?.city ?? team}</Text>
        <Text style={[styles.title, { color: readableOn(teamColor(team, th.primary)) }]}>{NFL_TEAM_INFO[team]?.name ?? team} defense</Text>
        <Text style={[styles.heroWatermark, { color: readableOn(teamColor(team, th.primary)) }]}>{team}</Text>
      </View>

      {loading ? (
        <Text style={styles.statusText}>Loading the defense…</Text>
      ) : groupedRoster.length === 0 ? (
        <Text style={styles.statusText}>No defensive players found.</Text>
      ) : (
        groupedRoster.map(([positionKey, playersInGroup]: [string, any[]]) => (
          <View key={positionKey} style={styles.groupBlock}>
            <View style={styles.groupHead}>
              <Text style={[styles.groupChip, positionChip(positionKey, isDark)]}>{positionKey}</Text>
              <Text style={styles.groupCount}>{playersInGroup.length}</Text>
            </View>
            {playersInGroup.map((defPlayer: any, i: number) => {
              const depthOrder = Number(defPlayer?.depth_chart_order);
              return (
                <TouchableOpacity
                  key={String(defPlayer.player_id)}
                  style={[styles.playerRow, i === playersInGroup.length - 1 && { borderBottomWidth: 0 }]}
                  accessibilityRole="button"
                  onPress={() =>
                    navigation.navigate('PlayerDetails', {
                      player: defPlayer,
                      stats: {},
                      week,
                      fantasyPoints: 0,
                    })
                  }
                >
                  <Text style={styles.depth}>{Number.isFinite(depthOrder) ? depthOrder : '–'}</Text>
                  <Image source={{ uri: getHeadshotUrl(defPlayer) }} style={styles.playerImage} />
                  <View style={styles.playerMeta}>
                    <Text style={styles.playerName}>{defPlayer.full_name || 'Unknown player'}</Text>
                    {!!defPlayer?.number && <Text style={styles.playerSub}>#{defPlayer.number}</Text>}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const makeStyles = (th: Palette) => ({
  container: { flex: 1, backgroundColor: th.background },
  content: { padding: 16, gap: 14 },
  hero: { borderRadius: 26, padding: 20, paddingTop: 22, overflow: 'hidden', ...shadowFor(th), ...teamSheen },
  heroCity: { fontSize: 13, fontWeight: '700', opacity: 0.85 },
  title: { ...display, fontSize: 40, lineHeight: 42 },
  heroWatermark: { ...display, position: 'absolute', right: -6, bottom: -18, fontSize: 110, opacity: 0.14 },
  statusText: { fontSize: 15, color: th.textMuted, marginTop: 10, textAlign: 'center' },
  groupBlock: { backgroundColor: th.surface, borderRadius: 22, borderWidth: 1, borderColor: th.border, paddingHorizontal: 14, paddingVertical: 10 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  groupChip: { fontSize: 12, fontWeight: '800', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  groupCount: { fontSize: 12, color: th.textSubtle, fontWeight: '700' },
  playerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: th.border, minHeight: 56 },
  depth: { ...display, width: 22, fontSize: 22, color: th.textSubtle, textAlign: 'center' },
  playerImage: { width: 40, height: 40, borderRadius: 20, backgroundColor: th.surfaceMuted },
  playerMeta: { flex: 1 },
  playerName: { fontSize: 15, fontWeight: '700', color: th.text },
  playerSub: { fontSize: 12, color: th.textMuted, marginTop: 2 },
});
