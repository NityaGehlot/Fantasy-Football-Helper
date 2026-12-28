import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, ActivityIndicator, useWindowDimensions } from 'react-native';
import { Ionicons } from '../components/Icon';
import { getLeagueUsers, getPlayersFromGithub, getRosters, getTrendingPlayers, TrendType } from '../services/sleeperAPI';
import { ownershipLabel, ownershipMap, type Ownership } from '../services/leagueOwnership';
import TradeForSheet from '../components/TradeForSheet';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../AppNavigator';
import SectionIcon, { SECTION_HUES } from '../components/SectionIcon';
import PlayerCard from '../components/PlayerCard';
import SearchBarAndFilter from '../components/SearchBarAndFilter';
import LeagueNewsCarousel from '../components/LeagueNewsCarousel';
import FavoritesNews from '../components/FavoritesNews';
import ExtensionPromoCard from '../components/ExtensionPromoCard';
import DropAlerts from '../components/DropAlerts';
import { useFantasy } from '../context/FantasyContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { getPositionColor, radius, shadowFor, type Palette } from '../theme';

const TRENDING_PREVIEW = 10;

const getHeadshotUrl = (player: any) => {
  if (player?.espn_id) return `https://a.espncdn.com/i/headshots/nfl/players/full/${player.espn_id}.png`;
  if (player?.player_id) return `https://sleepercdn.com/content/nfl/players/thumb/${player.player_id}.jpg`;
  return 'https://upload.wikimedia.org/wikipedia/commons/1/14/No_Image_Available.jpg';
};

const getTeamLogo = (teamAbbrev: string) => {
  if (!teamAbbrev) return 'https://upload.wikimedia.org/wikipedia/commons/1/14/No_Image_Available.jpg';
  return `https://static.www.nfl.com/t_q-best/league/api/clubs/logos/${teamAbbrev.trim()}`;
};

const formatCount = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

export default function HomeScreen() {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { width } = useWindowDimensions();
  const [players, setPlayers] = useState<any>({});
  const [trendingPlayers, setTrendingPlayers] = useState<any[]>([]);
  const [loadingTrending, setLoadingTrending] = useState(true);
  const [trendType, setTrendType] = useState<TrendType>('add');
  const [showAllTrending, setShowAllTrending] = useState(false);

  type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'MainTabs'>;
  const navigation = useNavigation<NavigationProp>();
  const { sendChatMessage, isChatTyping, activeLeagueId, myTeam } = useFantasy();
  // Who owns each player in your open league (for "On Team X" and "Trade for him").
  const [owners, setOwners] = useState<Map<string, Ownership> | null>(null);
  const [tradeFor, setTradeFor] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    setOwners(null);
    if (!activeLeagueId) return;
    let cancelled = false;
    Promise.all([getRosters(activeLeagueId), getLeagueUsers(activeLeagueId).catch(() => [])])
      .then(([rosters, users]) => !cancelled && setOwners(ownershipMap(rosters, users, myTeam?.ownerId)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeLeagueId, myTeam?.ownerId]);

  // Ask the assistant who to drop from your roster to make room for this player.
  const askWhoToDrop = (playerName: string) => {
    if (!playerName || isChatTyping) return;
    sendChatMessage(`Who should I drop to pick up ${playerName}?`);
    navigation.navigate('MainTabs', { screen: 'ChatBot' });
  };

  useEffect(() => {
    getPlayersFromGithub().then(setPlayers).catch(err => console.error('Error loading players:', err));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadingTrending(true);
    getTrendingPlayers(trendType, 25)
      .then(data => !cancelled && setTrendingPlayers(data))
      .catch(err => console.error('Error loading trending players:', err))
      .finally(() => !cancelled && setLoadingTrending(false));
    return () => {
      cancelled = true;
    };
  }, [trendType]);

  const openPlayer = (player: any) => navigation.navigate('PlayerDetails', { player, stats: {}, fantasyPoints: 0 });
  const isAdd = trendType === 'add';
  const visibleTrending = showAllTrending ? trendingPlayers : trendingPlayers.slice(0, TRENDING_PREVIEW);

  // On a wide window the page splits in two: news and trending on the left, your own things on the right.
  const twoColumns = width >= 1180;
  // One of your players is among today's most dropped
  const dropAlerts = (
      <DropAlerts
        players={players}
        onAsk={q => {
          if (isChatTyping) return;
          sendChatMessage(q);
          navigation.navigate('MainTabs', { screen: 'ChatBot' });
        }}
      />
  );
  // A head-to-head panel: two open slots facing each other, so it reads as a matchup at a glance.
  const openCompare = () => navigation.navigate('ComparePlayer', {});
  const compareCard = (
    <View style={[styles.compareCard, twoColumns && { marginTop: 8 }]}>
      <TouchableOpacity style={styles.faceOff} onPress={openCompare} accessibilityLabel="Compare two players" activeOpacity={0.8}>
        <View style={styles.slot}>
          <Ionicons name="person-add-outline" size={22} color={colors.primary} />
        </View>
        <View style={styles.vs}>
          <Text style={styles.vsText}>vs</Text>
        </View>
        <View style={styles.slot}>
          <Ionicons name="person-add-outline" size={22} color={colors.primary} />
        </View>
      </TouchableOpacity>
      <Text style={styles.compareTitle}>Compare players</Text>
      <Text style={styles.compareSub}>Season stats, recent weeks and this week's matchup, side by side.</Text>
      <TouchableOpacity style={styles.compareBtn} onPress={openCompare} activeOpacity={0.85}>
        <Ionicons name="git-compare-outline" size={16} color={colors.onPrimary} />
        <Text style={styles.compareBtnText}>Pick two players</Text>
      </TouchableOpacity>
    </View>
  );
  const trendingSection = (
    <View>
      <View style={[styles.sectionHeader, twoColumns && { marginTop: 14 }]}>
        <SectionIcon icon="trending-up" hue={SECTION_HUES.trending} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Trending on Sleeper</Text>
          <Text style={styles.subtitle}>Most {isAdd ? 'added' : 'dropped'} in the last 24 hours</Text>
        </View>
        <View style={styles.segment}>
          {(['add', 'drop'] as TrendType[]).map(t => (
            <TouchableOpacity key={t} style={[styles.segmentBtn, trendType === t && styles.segmentBtnOn]} onPress={() => setTrendType(t)}>
              <Text style={[styles.segmentText, trendType === t && styles.segmentTextOn]}>{t === 'add' ? 'Adds' : 'Drops'}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.trendingCard}>
        {loadingTrending ? (
          <View style={{ padding: 30 }}><ActivityIndicator /></View>
        ) : trendingPlayers.length === 0 ? (
          <Text style={styles.empty}>No trending data right now.</Text>
        ) : (
          visibleTrending.map((item, index) => {
            const player = { ...(players[item.player_id] ?? item), player_id: item.player_id };
            const pos = String(player.position_for_FFHelper || player.position || player.position_listed_on_sleeper || '').toUpperCase().trim();
            const name = player.full_name || `${player.first_name ?? ''} ${player.last_name ?? ''}`.trim();
            const owner = owners?.get(String(item.player_id));
            const ownedByOther = !!owner && !owner.mine;
            return (
              <TouchableOpacity key={item.player_id} style={styles.trendRow} onPress={() => openPlayer(player)}>
                <Text style={styles.rank}>{index + 1}</Text>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <PlayerCard
                    player={player}
                    compact
                    hideBadge={width < 600}
                    position={pos}
                    positionColor={getPositionColor(pos)}
                    imageUri={pos === 'DEF' ? getTeamLogo(player.team) : getHeadshotUrl(player)}
                    note={owners ? { text: ownershipLabel(owner, true), color: owner?.mine ? colors.primary : !owner ? colors.success : colors.textMuted } : null}
                  />
                </View>
                <View style={styles.trendInfo}>
                  <View style={styles.trendCountRow}>
                    <Ionicons name={isAdd ? 'arrow-up' : 'arrow-down'} size={13} color={isAdd ? colors.success : colors.danger} />
                    <Text style={[styles.trendCount, { color: isAdd ? colors.success : colors.danger }]}>{formatCount(Number(item.count) || 0)}</Text>
                  </View>
                  {ownedByOther && myTeam ? (
                    <TouchableOpacity
                      style={styles.dropAskBtn}
                      onPress={() => setTradeFor({ id: String(item.player_id), name })}
                      accessibilityLabel={`Build a trade offer for ${name}`}
                    >
                      <Text style={styles.dropAskText} numberOfLines={1}>Trade for him</Text>
                    </TouchableOpacity>
                  ) : isAdd && !owner?.mine ? (
                    <TouchableOpacity
                      style={styles.dropAskBtn}
                      onPress={() => askWhoToDrop(name)}
                      accessibilityLabel={`Ask who to drop to pick up ${name}`}
                    >
                      <Text style={styles.dropAskText} numberOfLines={1}>Who to drop?</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })
        )}
        {trendingPlayers.length > TRENDING_PREVIEW && (
          <TouchableOpacity style={styles.showMore} onPress={() => setShowAllTrending(s => !s)}>
            <Text style={styles.showMoreText}>{showAllTrending ? 'Show less' : `Show all ${trendingPlayers.length}`}</Text>
            <Ionicons name={showAllTrending ? 'chevron-up' : 'chevron-down'} size={16} color={colors.primary} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  const tradeSheet = myTeam && activeLeagueId && (
    <TradeForSheet visible={!!tradeFor} team={myTeam} leagueId={activeLeagueId} player={tradeFor} onClose={() => setTradeFor(null)} />
  );

  // Wide window: two columns that scroll on their own, so the trending list can be browsed
  // while the news stays put.
  if (twoColumns) {
    return (
      <View style={styles.container}>
        <View style={styles.columns}>
          <ScrollView style={styles.mainColumn} contentContainerStyle={styles.columnContent} keyboardShouldPersistTaps="handled">
            {/* Search, alerts about your players, what you follow, then league news. Compare and
                trending sit in the right column. */}
            <SearchBarAndFilter players={players} onSelect={openPlayer} />
            {dropAlerts}
            <FavoritesNews players={players} />
            <LeagueNewsCarousel />
            <ExtensionPromoCard />
          </ScrollView>
          <ScrollView style={styles.sideColumn} contentContainerStyle={styles.columnContent}>
            {compareCard}
            {trendingSection}
          </ScrollView>
        </View>
        {tradeSheet}
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 28 }} keyboardShouldPersistTaps="handled">
      <SearchBarAndFilter players={players} onSelect={openPlayer} />
      {dropAlerts}
      <FavoritesNews players={players} />
      <LeagueNewsCarousel />
      <ExtensionPromoCard />
      {compareCard}
      {trendingSection}
      {tradeSheet}
    </ScrollView>
  );
}

const makeStyles = (c: Palette) => ({
  container: { flex: 1, backgroundColor: c.background },
  columns: { flex: 1, flexDirection: 'row' as const, minHeight: 0 },
  mainColumn: { flex: 1, minWidth: 0 },
  // Same top and side spacing in both columns, so their first lines sit level.
  columnContent: { paddingTop: 8, paddingBottom: 32, paddingHorizontal: 8 },
  sideColumn: { width: 480, flexGrow: 0, flexShrink: 0, borderLeftWidth: 1, borderLeftColor: c.border },
  compareCard: { marginHorizontal: 16, marginTop: 22, paddingVertical: 20, paddingHorizontal: 18, alignItems: 'center' as const, backgroundColor: c.primarySoft, borderRadius: radius.lg, borderWidth: 1.5, borderColor: c.primary },
  faceOff: { flexDirection: 'row' as const, alignItems: 'center' as const, marginBottom: 12 },
  slot: { width: 56, height: 56, borderRadius: 28, borderWidth: 2, borderStyle: 'dashed' as const, borderColor: c.primary, backgroundColor: c.surface, alignItems: 'center' as const, justifyContent: 'center' as const },
  // The "vs" disk overlaps both slots slightly, like a matchup graphic.
  vs: { width: 30, height: 30, borderRadius: 15, marginHorizontal: -6, zIndex: 1, backgroundColor: c.primary, alignItems: 'center' as const, justifyContent: 'center' as const, borderWidth: 3, borderColor: c.primarySoft },
  vsText: { color: c.onPrimary, fontSize: 12, fontWeight: '900' as const, marginTop: -1 },
  compareTitle: { fontSize: 20, fontWeight: '800' as const, color: c.text, textAlign: 'center' as const },
  compareSub: { fontSize: 13, color: c.textMuted, marginTop: 4, textAlign: 'center' as const, maxWidth: 300, lineHeight: 18 },
  compareBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 7, marginTop: 14, paddingHorizontal: 18, paddingVertical: 10, borderRadius: radius.pill, backgroundColor: c.primary },
  compareBtnText: { color: c.onPrimary, fontSize: 14, fontWeight: '800' as const },
  sectionHeader: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, paddingHorizontal: 16, marginTop: 22, marginBottom: 10 },
  title: { fontSize: 20, fontWeight: '800' as const, color: c.text },
  subtitle: { fontSize: 12, color: c.textMuted, marginTop: 2 },
  segment: { flexDirection: 'row' as const, backgroundColor: c.surfaceMuted, borderRadius: radius.pill, padding: 3 },
  segmentBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill },
  segmentBtnOn: { backgroundColor: c.surface, ...shadowFor(c) },
  segmentText: { fontSize: 12, fontWeight: '700' as const, color: c.textMuted },
  segmentTextOn: { color: c.text },
  trendingCard: { marginHorizontal: 16, backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, overflow: 'hidden' as const },
  empty: { color: c.textMuted, padding: 20, textAlign: 'center' as const },
  trendRow: { flexDirection: 'row' as const, alignItems: 'center' as const, paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: c.border, gap: 10 },
  rank: { width: 20, textAlign: 'center' as const, fontSize: 13, fontWeight: '800' as const, color: c.textSubtle },
  // Fixed-width column, left-aligned, so the adds count and the "Who to drop?" button line up.
  trendInfo: { width: 104, alignItems: 'flex-end' as const, gap: 6, flexShrink: 0 },
  trendCountRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 2 },
  trendCount: { fontSize: 15, fontWeight: '800' as const },
  owner: { fontSize: 11, fontWeight: '700' as const, color: c.textMuted, marginTop: 3, marginLeft: 58 },
  dropAskBtn: { backgroundColor: c.primarySoft, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4 },
  dropAskText: { fontSize: 11, fontWeight: '700' as const, color: c.primary },
  showMore: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 4, paddingVertical: 12 },
  showMoreText: { color: c.primary, fontWeight: '700' as const, fontSize: 13 },
});
