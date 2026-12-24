// app/components/MessageTradeButton.tsx
// "Message about this trade": opens the one-to-one chat with the other team with the trade
// attached. If that team isn't on FF Helper yet, offers an invite link instead.

import React, { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useFantasy } from '../context/FantasyContext';
import { useChat } from '../context/ChatContext';
import { ensureDmChat } from '../services/leagueChat';
import { dmPartnerFor, joinLink, type TradeCard } from '../services/leagueChatCore';
import type { TradeIdea } from '../services/tradeFormat';
import { radius, type Palette } from '../theme';

export function tradeCardFrom(idea: TradeIdea, me: { ownerId: string; rosterId: number }): TradeCard {
  const pick = (ps: { id: string; name: string; position: string }[]) => ps.map(p => ({ id: String(p.id), name: p.name, position: p.position }));
  return {
    fromOwnerId: String(me.ownerId),
    toOwnerId: String(idea.partner.ownerId),
    fromRosterId: me.rosterId,
    toRosterId: idea.partner.rosterId,
    fromGives: pick(idea.give),
    toGives: pick(idea.get),
  };
}

export function inviteLink(leagueId: string): string {
  const origin = String((globalThis as any)?.location?.origin ?? 'https://nityagehlot.github.io');
  const base = process.env.EXPO_BASE_URL ?? (origin.includes('github.io') ? '/Fantasy-Football-Helper' : '');
  return joinLink(origin, base, leagueId);
}

export default function MessageTradeButton({ idea, onOpened }: { idea: TradeIdea; onOpened?: () => void }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<any>();
  const { myTeam } = useFantasy();
  const { claims, myClaim, leagueId } = useChat();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (!myTeam || !leagueId) return null;
  const partner = dmPartnerFor(claims, String(idea.partner.ownerId));

  const open = async () => {
    if (!myClaim) {
      setNote('Open the Messages tab first to join your league chat.');
      return;
    }
    if (!partner) {
      await Clipboard.setStringAsync(inviteLink(leagueId)).catch(() => undefined);
      setNote(`${idea.partner.teamName} isn't on FF Helper yet. Invite link copied: paste it in Sleeper's chat.`);
      return;
    }
    setBusy(true);
    try {
      const chatId = await ensureDmChat(leagueId, myClaim, partner);
      onOpened?.();
      navigation.navigate('Chat', { chatId, draftTrade: tradeCardFrom(idea, { ownerId: String(myTeam.ownerId), rosterId: myTeam.rosterId }) });
    } catch {
      setNote("Couldn't open the chat. You may be blocked, or you're offline.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Pressable style={styles.btn} onPress={open} disabled={busy} accessibilityRole="button">
        <Ionicons name={partner ? 'chatbubble-ellipses-outline' : 'person-add-outline'} size={15} color={colors.primary} />
        <Text style={styles.text}>{partner ? 'Message about this trade' : `Invite ${idea.partner.teamName} to chat`}</Text>
      </Pressable>
      {note && <Text style={styles.note}>{note}</Text>}
    </>
  );
}

const makeStyles = (c: Palette) => ({
  btn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, alignSelf: 'flex-start' as const, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.sm, borderWidth: 1, borderColor: c.primary, marginTop: 6 },
  text: { fontSize: 13, fontWeight: '700' as const, color: c.primary },
  note: { fontSize: 12, color: c.textMuted, marginTop: 4, lineHeight: 16 },
});
