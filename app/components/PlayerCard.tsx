import React from 'react';
import { View, Text, Image } from 'react-native';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import PosBadge from './PosBadge';
import { injuryLabel, injuryShort, isOutStatus } from '../services/injuryFormat';
import { usePlayerStatus } from '../hooks/usePlayerStatus';
import { statusForPlayer } from '../services/playerStatus';
import { getPositionColor, litChip, positionChip, readableOn, type Palette } from '../theme';
import { teamColor } from '../services/following';

interface Props {
  player: any;
  stats?: any;
  statLine?: string[];
  points?: number;
  imageUri?: string;
  position?: string;
  positionColor?: string;
  compact?: boolean;
  /** Compact rows only: one more line under the name, e.g. who owns him in your league. */
  note?: { text: string; color?: string } | null;
  // Narrow layout for side-by-side columns (smaller badge/photo, wrapping name).
  dense?: boolean;
  team?: string;
  // Bye week for the week being shown (overrides the current-week lookup)
  onBye?: boolean;
  // Use today's injury/bye status when stats don't say (turn off for past weeks)
  showCurrentStatus?: boolean;
  // Compact rows only: leave out the position badge when the row is short on width
  // (the line under the name still names the position).
  hideBadge?: boolean;
  // Projected points for the game (shown under the score while it's not final)
  projected?: number;
  // His game this week hasn't started: the position badge lights up
  yetToPlay?: boolean;
}

// Flex slots are labeled the way Sleeper labels them.
const FLEX_LABELS: Record<string, string> = {
  FLEX: 'FLEX',
  SUPER_FLEX: 'SF',
  REC_FLEX: 'W/T',
  WRRB_FLEX: 'W/R',
  IDP_FLEX: 'IDP',
};

export default function PlayerCard({ player, stats, statLine = [], points = 0, imageUri, position, positionColor, compact = false, note, dense = false, team, onBye, showCurrentStatus = true, projected, hideBadge = false, yetToPlay = false }: Props) {
  const { colors, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const status = usePlayerStatus();
  const current = showCurrentStatus ? statusForPlayer(status, player) : null;

  // The stats row wins when it has a designation; otherwise use today's injury report.
  const statsStatus = String(stats?.injury_status ?? "").toUpperCase().trim();
  const injuryStatus = statsStatus && statsStatus !== "ACTIVE" ? statsStatus : String(current?.injuryStatus ?? "").toUpperCase();
  const injuryType =
    stats?.primary_injury || stats?.practice_primary_injury || stats?.secondary_injury || current?.injury || "";
  // Designation with the type of injury next to it, e.g. "Questionable · Ankle".
  const injuryText = [injuryLabel(injuryStatus), injuryType].filter(Boolean).join(" · ");
  const isBye = onBye ?? (String(stats?.team_status ?? "").toLowerCase().includes("bye") || !!current?.onBye);
  const isOut = isOutStatus(injuryStatus) || injuryStatus === "INJURED RESERVE" || injuryStatus === "IR-R";
  const isQuestionable = ["QUESTIONABLE", "DOUBTFUL"].includes(injuryStatus);
  const injuryBadge = isOut ? (injuryShort(injuryStatus) || "O") : isQuestionable ? injuryShort(injuryStatus) : "";

  const Pills = (
    <>
      {!!injuryBadge && (
        <View style={[styles.injuryPill, { backgroundColor: isOut ? colors.danger : colors.warning }]}>
          <Text style={[styles.injuryPillText, { color: readableOn(isOut ? colors.danger : colors.warning) }]}>{injuryBadge}</Text>
        </View>
      )}
      {isBye && (
        <View style={[styles.injuryPill, { backgroundColor: colors.textSubtle }]}>
          <Text style={[styles.injuryPillText, { color: readableOn(colors.textSubtle) }]}>BYE</Text>
        </View>
      )}
    </>
  );

  const slot = String(position || player.position || '').toUpperCase();
  const flexLabel = FLEX_LABELS[slot];
  const badgeLabel = flexLabel ?? (compact ? slot : String(player.position || slot));
  const badgeColor = flexLabel ? getPositionColor('FLEX') : positionColor || '#aaa';
  const teamLabel = team ?? stats?.team ?? player.team ?? '';

  const Badge = (
    <PosBadge
      position={flexLabel ? 'FLEX' : String(player.position || slot)}
      label={badgeLabel}
      style={compact ? styles.badgeCompact : styles.badge}
      textStyle={compact ? styles.badgeTextCompact : styles.badgeText}
      lit={yetToPlay}
      litPosition={String(player.position || slot)}
    />
  );

  // "Yet to play" pill in the player's position color (text, not just the lit badge)
  const yetChip = positionChip(String(player.position || slot), isDark);
  const YetPill = yetToPlay ? (
    <View style={[styles.yetPill, { backgroundColor: yetChip.backgroundColor }]}>
      <View style={[styles.yetDot, { backgroundColor: yetChip.color }]} />
      <Text style={[styles.yetText, { color: yetChip.color }]}>Yet to play</Text>
    </View>
  ) : null;
  const dense_lit = yetToPlay ? litChip(String(player.position || slot)) : null;

  // Headshots wear a ring in the player's team color, like the band on his page.
  const ringTeam = String(player.team || team || '');
  const ring = { borderWidth: 2.5, borderColor: teamColor(ringTeam, colors.border) };

  if (compact) {
    return (
      <View style={styles.compactRow}>
        {!hideBadge && Badge}
        <Image source={{ uri: imageUri || '' }} style={[styles.imageCompact, ring]} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
            <Text style={styles.nameCompact} numberOfLines={2}>{player.full_name}</Text>
            {Pills}
          </View>
          <Text style={styles.sub}>{`${slot}${player.team ? ` • ${player.team}` : ''}`}</Text>
          {(isOut || isQuestionable) && !!injuryText && (
            <Text style={[styles.injuryTextCompact, { color: isOut ? colors.danger : colors.warning }]} numberOfLines={1}>{injuryText}</Text>
          )}
          {!!note?.text && (
            <Text style={[styles.sub, { color: note.color ?? colors.textMuted, fontWeight: '600', marginTop: 2 }]} numberOfLines={1}>{note.text}</Text>
          )}
        </View>
      </View>
    );
  }

  if (dense) {
    return (
      <View style={styles.denseRow}>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <View style={[styles.badgeDense, { backgroundColor: dense_lit?.backgroundColor ?? badgeColor }, dense_lit && ({ boxShadow: `0px 0px 8px ${dense_lit.backgroundColor}88` } as any)]}>
            <Text style={[styles.badgeTextDense, dense_lit && { color: dense_lit.color }]}>{badgeLabel}</Text>
          </View>
          <Image source={{ uri: imageUri || '' }} style={[styles.imageDense, ring]} />
        </View>
        <View style={{ flex: 1, minWidth: 0, marginLeft: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
            <Text style={styles.nameDense} numberOfLines={2}>{player.full_name}</Text>
            {Pills}
          </View>
          <Text style={styles.statLine} numberOfLines={1}>{player.position}{teamLabel ? ` • ${teamLabel}` : ''}</Text>
          {(isOut || isQuestionable) && !!injuryText && (
            <Text style={[styles.injuryTextCompact, { color: isOut ? colors.danger : colors.warning }]} numberOfLines={2}>{injuryText}</Text>
          )}
          {statLine.length > 0 && <Text style={styles.statLine} numberOfLines={2}>{statLine.join(' · ')}</Text>}
          {YetPill}
          <Text style={styles.pointsDense}>
            {(points || 0).toFixed(2)}
            {projected !== undefined && <Text style={styles.projText}>{`  proj ${projected.toFixed(2)}`}</Text>}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.row}>
      {Badge}
      <Image source={{ uri: imageUri || '' }} style={[styles.image, ring]} />

      <View style={{ marginLeft: 10, flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={styles.name} numberOfLines={1}>{player.full_name}</Text>
          {Pills}
        </View>

        <Text style={styles.sub}>{player.position}{teamLabel ? ` • ${teamLabel}` : ''}</Text>

        <View style={{ marginTop: 4 }}>
          {(isOut || isQuestionable) && !!injuryText ? (
            <Text style={[styles.injuryText, { color: isOut ? colors.danger : colors.warning }]}>{injuryText}</Text>
          ) : null}

          {statLine && statLine.length > 0 ? (
            statLine.map((line, index) => (
              <Text key={index} style={[styles.statLine, { marginTop: index === 0 ? 0 : 2 }]}>
                {line}
              </Text>
            ))
          ) : (
            <Text style={styles.statLine}>{isBye ? "Bye week" : "No stats recorded"}</Text>
          )}
          {YetPill}
        </View>
      </View>

      <View style={styles.points}>
        <Text style={styles.pointsText}>{(points || 0).toFixed(2)}</Text>
        {projected !== undefined && <Text style={styles.projText}>proj {projected.toFixed(2)}</Text>}
      </View>
    </View>
  );
}

const makeStyles = (c: Palette) => ({
  yetPill: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 5, alignSelf: 'flex-start' as const, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, marginTop: 4 },
  yetDot: { width: 6, height: 6, borderRadius: 3 },
  yetText: { fontSize: 11, fontWeight: '800' as const },
  compactRow: { flexDirection: 'row' as const, alignItems: 'center' as const },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, paddingVertical: 12, width: '100%' as const, paddingHorizontal: 16 },
  badge: { width: 52, height: 26, borderRadius: 6, justifyContent: 'center' as const, alignItems: 'center' as const, marginRight: 10 },
  badgeCompact: { width: 48, height: 24, borderRadius: 6, justifyContent: 'center' as const, alignItems: 'center' as const, marginRight: 10 },
  badgeText: { color: '#fff', fontWeight: '800' as const, fontSize: 13 },
  badgeTextCompact: { color: '#fff', fontWeight: '800' as const, fontSize: 12 },
  image: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.surfaceMuted },
  imageCompact: { width: 44, height: 44, borderRadius: 22, marginRight: 12, backgroundColor: c.surfaceMuted },
  name: { fontSize: 16, fontWeight: '700' as const, color: c.text, flexShrink: 1 },
  nameCompact: { fontSize: 15, fontWeight: '700' as const, color: c.text },
  sub: { fontSize: 13, color: c.textMuted, marginTop: 1 },
  injuryPill: { borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  injuryPillText: { color: '#fff', fontWeight: '800' as const, fontSize: 11 },
  injuryText: { fontSize: 12, marginBottom: 3, fontWeight: '600' as const },
  injuryTextCompact: { fontSize: 11, fontWeight: '600' as const, marginTop: 1 },
  projText: { fontSize: 11, fontWeight: '600' as const, color: c.textMuted },
  statLine: { fontSize: 12, color: c.textMuted },
  points: { width: 72, alignItems: 'flex-end' as const, marginLeft: 'auto' as const },
  denseRow: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, paddingVertical: 10, paddingHorizontal: 8, width: '100%' as const },
  badgeDense: { minWidth: 34, height: 20, paddingHorizontal: 4, borderRadius: 5, justifyContent: 'center' as const, alignItems: 'center' as const },
  badgeTextDense: { color: '#fff', fontWeight: '800' as const, fontSize: 10 },
  imageDense: { width: 32, height: 32, borderRadius: 16, backgroundColor: c.surfaceMuted },
  nameDense: { fontSize: 13, fontWeight: '700' as const, color: c.text, flexShrink: 1 },
  pointsDense: { fontSize: 15, fontWeight: '800' as const, color: c.text, marginTop: 2 },
  pointsText: { fontSize: 18, fontWeight: '800' as const, textAlign: 'right' as const, color: c.text },
});
