// app/screens/MessagesScreen.tsx
// League chat, one-to-one chats with teams on FF Helper, and invites for everyone else.

import { VISIBLE_SCROLLBAR, useVisibleScrollbars } from '../components/visibleScrollbar';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { ChatPane } from './ChatScreen';
import EmptyState from '../components/EmptyState';
import { navigationRef } from '../navigationRef';
import { Ionicons } from '../components/Icon';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useFantasy } from '../context/FantasyContext';
import { useChat } from '../context/ChatContext';
import { getLeagueUsers, getRosters } from '../services/sleeperAPI';
import { ensureDmChat } from '../services/leagueChat';
import { dmChatId, leagueChatId } from '../services/leagueChatCore';
import { inviteLink } from '../components/MessageTradeButton';
import { display, radius, type Palette } from '../theme';

type LeagueTeam = { ownerId: string; teamName: string; displayName: string };

const timeAgo = (ms: number | null) => {
  if (!ms) return '';
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
};

export default function MessagesScreen() {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<any>();
  const { myTeam, activeLeagueId, leagues } = useFantasy();
  const { claims, myClaim, claimStatus, chats, unread, myUid, retryClaim } = useChat();
  const [teams, setTeams] = useState<LeagueTeam[]>([]);
  const [copied, setCopied] = useState(false);
  const leagueName = leagues.find(l => l.leagueId === activeLeagueId)?.name ?? 'your league';
  // Laptop layout (like iMessage or Discord): the open chat on the left, every chat on the right.
  const { width } = useWindowDimensions();
  const split = width >= 1000;
  useVisibleScrollbars();
  const [openChatId, setOpenChatId] = useState<string | null>(null);
  useEffect(() => setOpenChatId(null), [activeLeagueId]);
  const shownChatId = openChatId ?? (myClaim && activeLeagueId ? leagueChatId(activeLeagueId) : null);
  const openChat = (chatId: string) => (split ? setOpenChatId(chatId) : navigation.navigate('Chat', { chatId }));

  useEffect(() => {
    if (!activeLeagueId) return;
    let cancelled = false;
    Promise.all([getRosters(activeLeagueId).catch(() => []), getLeagueUsers(activeLeagueId).catch(() => [])]).then(([rosters, users]: any[]) => {
      if (cancelled) return;
      const byId = new Map((users ?? []).map((u: any) => [String(u.user_id), u]));
      setTeams(
        (rosters ?? [])
          .filter((r: any) => r.owner_id)
          .map((r: any) => {
            const u: any = byId.get(String(r.owner_id));
            return { ownerId: String(r.owner_id), teamName: u?.metadata?.team_name || u?.display_name || `Team ${r.roster_id}`, displayName: u?.display_name || '' };
          })
      );
    });
    return () => {
      cancelled = true;
    };
  }, [activeLeagueId]);

  const claimedBy = useMemo(() => new Map(claims.map(c => [c.ownerId, c])), [claims]);
  const leagueChat = chats.find(c => c.kind === 'league');
  const dmFor = (uid: string) => (activeLeagueId && myUid ? chats.find(c => c.id === dmChatId(activeLeagueId, myUid, uid)) : undefined);
  const others = teams.filter(t => t.ownerId !== String(myTeam?.ownerId ?? ''));
  const onApp = others
    .filter(t => claimedBy.has(t.ownerId))
    .sort((a, b) => (dmFor(claimedBy.get(b.ownerId)!.uid)?.lastMessageAt ?? 0) - (dmFor(claimedBy.get(a.ownerId)!.uid)?.lastMessageAt ?? 0));
  const notOnApp = others.filter(t => !claimedBy.has(t.ownerId));

  const invite = async () => {
    if (!activeLeagueId) return;
    await Clipboard.setStringAsync(inviteLink(activeLeagueId)).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const openDm = async (t: LeagueTeam) => {
    const them = claimedBy.get(t.ownerId);
    if (!them || !myClaim || !activeLeagueId) return;
    const chatId = await ensureDmChat(activeLeagueId, myClaim, them).catch(() => null);
    if (chatId) openChat(chatId);
  };

  if (!activeLeagueId) {
    return (
      <EmptyState
        icon="chatbubbles-outline"
        title="No league yet"
        text="Add your Sleeper league to chat with your league-mates."
        action={{ label: 'Add a league', onPress: () => navigationRef.isReady() && navigationRef.navigate('MainTabs', { screen: 'Fantasy' } as any) }}
      />
    );
  }
  if (!myTeam) {
    return (
      <EmptyState
        icon="chatbubbles-outline"
        title="Join your league's chat"
        text="Pick your team on the Fantasy tab, then chat with your league or message one manager."
        action={{ label: 'Go to Fantasy', onPress: () => navigationRef.isReady() && navigationRef.navigate('MainTabs', { screen: 'Fantasy' } as any) }}
      />
    );
  }

  const list = (
    <ScrollView {...(split ? VISIBLE_SCROLLBAR : null)} style={split ? styles.listColumn : { flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      {split && <Text style={styles.listTitle}>Chats</Text>}
      {typeof claimStatus === 'object' && (
        <View style={[styles.banner, { borderColor: colors.warning }]}>
          <Ionicons name="alert-circle-outline" size={18} color={colors.warning} />
          <Text style={[styles.bannerText, { flex: 1 }]}>
            {myTeam.teamName} is already claimed in FF Helper by {claimStatus.takenBy}. If that's not right, ask your league. If you picked the wrong team, change it on the Fantasy tab.
          </Text>
        </View>
      )}
      {claimStatus === 'error' && (
        <Pressable style={[styles.banner, { borderColor: colors.danger }]} onPress={retryClaim}>
          <Ionicons name="cloud-offline-outline" size={18} color={colors.danger} />
          <Text style={[styles.bannerText, { flex: 1 }]}>Couldn't join your league chat. Tap to try again.</Text>
        </Pressable>
      )}

      <Pressable
        style={[styles.row, split && shownChatId === leagueChatId(activeLeagueId) && styles.rowOn]}
        disabled={!myClaim}
        onPress={() => openChat(leagueChatId(activeLeagueId))}
        accessibilityRole="button"
      >
        <View style={[styles.avatar, { backgroundColor: colors.primary }]}><Ionicons name="people" size={18} color={colors.onPrimary} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>League chat · {leagueName}</Text>
          <Text style={styles.preview} numberOfLines={1}>
            {leagueChat?.lastMessagePreview || `${claims.length} ${claims.length === 1 ? 'person' : 'people'} on FF Helper`}
          </Text>
        </View>
        <Text style={styles.time}>{timeAgo(leagueChat?.lastMessageAt ?? null)}</Text>
        {leagueChat && unread(leagueChat) && <View style={styles.dot} />}
      </Pressable>

      {onApp.length > 0 && <Text style={styles.section}>On FF Helper</Text>}
      {onApp.map(t => {
        const c = dmFor(claimedBy.get(t.ownerId)!.uid);
        return (
          <Pressable key={t.ownerId} style={[styles.row, split && !!c && shownChatId === c.id && styles.rowOn]} onPress={() => openDm(t)} disabled={!myClaim} accessibilityRole="button">
            <View style={styles.avatar}><Text style={styles.initial}>{t.teamName.slice(0, 1).toUpperCase()}</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{t.teamName}</Text>
              <Text style={styles.preview} numberOfLines={1}>{c?.lastMessagePreview || t.displayName || 'Say hi'}</Text>
            </View>
            <Text style={styles.time}>{timeAgo(c?.lastMessageAt ?? null)}</Text>
            {c && unread(c) && <View style={styles.dot} />}
          </Pressable>
        );
      })}

      {notOnApp.length > 0 && (
        <>
          <Text style={styles.section}>Not on FF Helper yet</Text>
          <View style={styles.inviteCard}>
            <Text style={styles.preview}>{notOnApp.map(t => t.teamName).join(', ')}</Text>
            <Pressable style={styles.inviteBtn} onPress={invite} accessibilityRole="button">
              <Ionicons name={copied ? 'checkmark' : 'link-outline'} size={15} color={colors.primary} />
              <Text style={styles.inviteText}>{copied ? 'Copied: paste it in Sleeper' : 'Copy invite link'}</Text>
            </Pressable>
          </View>
        </>
      )}
    </ScrollView>
  );

  if (!split) return list;
  return (
    <View style={styles.split}>
      <View style={styles.chatColumn}>
        {shownChatId ? (
          <ChatPane key={shownChatId} chatId={shownChatId} embedded />
        ) : (
          <EmptyState icon="chatbubbles-outline" title="Pick a chat" text="Choose the league chat or a manager on the right." />
        )}
      </View>
      {list}
    </View>
  );
}

const makeStyles = (c: Palette) => ({
  center: { flex: 1, alignItems: 'center' as const, justifyContent: 'center' as const, padding: 24, backgroundColor: c.background },
  muted: { color: c.textMuted, textAlign: 'center' as const, fontSize: 14, lineHeight: 20 },
  banner: { flexDirection: 'row' as const, gap: 8, alignItems: 'flex-start' as const, padding: 12, borderRadius: radius.md, borderWidth: 1, backgroundColor: c.surface },
  bannerText: { fontSize: 13, color: c.text, lineHeight: 18 },
  split: { flex: 1, flexDirection: 'row' as const, backgroundColor: c.background },
  chatColumn: { flex: 1, minWidth: 0, borderRightWidth: 1, borderRightColor: c.border },
  listColumn: { width: 380, flexGrow: 0, backgroundColor: c.background },
  listTitle: { ...display, fontSize: 30, lineHeight: 32, color: c.text },
  rowOn: { borderColor: c.primary, backgroundColor: c.primarySoft },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, padding: 12, borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: c.surfaceMuted },
  initial: { fontWeight: '800' as const, color: c.text, fontSize: 16 },
  name: { fontSize: 15, fontWeight: '700' as const, color: c.text },
  preview: { fontSize: 13, color: c.textMuted, marginTop: 2 },
  time: { fontSize: 12, color: c.textSubtle },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.primary },
  section: { fontSize: 12, fontWeight: '600' as const, color: c.textSubtle, letterSpacing: 0, marginTop: 6 },
  inviteCard: { padding: 12, borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, gap: 8 },
  inviteBtn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, alignSelf: 'flex-start' as const, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.sm, borderWidth: 1, borderColor: c.primary },
  inviteText: { fontSize: 13, fontWeight: '700' as const, color: c.primary },
});
