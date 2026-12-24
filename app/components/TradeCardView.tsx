// app/components/TradeCardView.tsx
// A trade attached to a chat message, shown from the reader's side, with "Grade it for me".

import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { useFantasy } from '../context/FantasyContext';
import { cardForViewer, type TradeCard } from '../services/leagueChatCore';
import { gradeTradeOffer, GRADE_COLORS, type TradeGrade } from '../services/tradeGrader';
import { radius, type Palette } from '../theme';

export default function TradeCardView({ card, compact = false }: { card: TradeCard; compact?: boolean }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { myTeam } = useFantasy();
  const view = myTeam ? cardForViewer(card, String(myTeam.ownerId)) : null;
  const [grading, setGrading] = useState(false);
  const [grade, setGrade] = useState<TradeGrade | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!view) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>Trade</Text>
        <Text style={styles.side}>{card.fromGives.map(p => p.name).join(', ')} ⇄ {card.toGives.map(p => p.name).join(', ')}</Text>
      </View>
    );
  }

  const run = async () => {
    if (!myTeam) return;
    setGrading(true);
    setError(null);
    try {
      setGrade(
        await gradeTradeOffer({
          leagueId: myTeam.leagueId,
          rosterId: myTeam.rosterId,
          ownerId: String(myTeam.ownerId),
          partnerRosterId: view.partnerRosterId,
          give: view.youGive.map(p => p.id),
          get: view.youGet.map(p => p.id),
          mode: view.mine ? 'send' : 'receive',
        })
      );
    } catch {
      setError("The trade grader isn't available right now.");
    } finally {
      setGrading(false);
    }
  };

  const list = (ps: { name: string; position: string }[]) => (ps.length ? ps.map(p => `${p.name} (${p.position})`).join(', ') : 'nothing');

  return (
    <View style={styles.card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name="swap-horizontal" size={15} color={colors.primary} />
        <Text style={styles.title}>{view.mine ? 'Trade you suggested' : 'Trade suggested to you'}</Text>
      </View>
      <Text style={styles.side}><Text style={styles.label}>You give: </Text>{list(view.youGive)}</Text>
      <Text style={styles.side}><Text style={styles.label}>You get: </Text>{list(view.youGet)}</Text>
      {!compact && (
        grade ? (
          <View style={styles.gradeRow}>
            <View style={[styles.badge, { backgroundColor: colors[GRADE_COLORS[grade.grade]] }]}>
              <Text style={styles.badgeText}>{grade.grade}</Text>
            </View>
            <Text style={[styles.side, { flex: 1 }]}>{grade.headline}</Text>
          </View>
        ) : (
          <Pressable style={styles.btn} onPress={run} disabled={grading} accessibilityRole="button">
            {grading ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name="ribbon-outline" size={14} color={colors.primary} />}
            <Text style={styles.btnText}>Grade it for me</Text>
          </Pressable>
        )
      )}
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const makeStyles = (c: Palette) => ({
  card: { backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, padding: 10, gap: 4, marginTop: 4 },
  title: { fontSize: 13, fontWeight: '800' as const, color: c.text },
  side: { fontSize: 13, color: c.text, lineHeight: 18 },
  label: { fontWeight: '700' as const, color: c.textMuted },
  gradeRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, marginTop: 4 },
  badge: { width: 30, height: 30, borderRadius: 15, alignItems: 'center' as const, justifyContent: 'center' as const },
  badgeText: { color: '#fff', fontWeight: '900' as const, fontSize: 15 },
  btn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, alignSelf: 'flex-start' as const, marginTop: 4, paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.sm, borderWidth: 1, borderColor: c.primary },
  btnText: { fontSize: 13, fontWeight: '700' as const, color: c.primary },
  error: { fontSize: 12, color: c.danger, marginTop: 2 },
});
