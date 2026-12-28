// app/components/LeagueNewsCarousel.tsx
// "Around the League" news: trades, injuries, returns, signings, as a vertical grid (a lead
// story, then even rows) that grows with "More stories". Phones get compact rows.

import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, Image, Linking, ActivityIndicator } from 'react-native';
import SectionIcon, { SECTION_HUES } from './SectionIcon';
import { Ionicons } from './Icon';
import { articlesForFilter, fillMissingImages, getLeagueNews, timeAgo, type LeagueNewsCategory, type LeagueNewsFeed } from '../services/leagueNews';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { isVideoArticle } from '../services/newsDiversity';
import { display, radius, shadowFor, type Palette } from '../theme';
import NewsFallbackCover from './NewsFallbackCover';

const FILTERS: { key: string; label: string; categories: LeagueNewsCategory[] | null }[] = [
  { key: 'all', label: 'Top stories', categories: null },
  { key: 'injury', label: 'Injuries', categories: ['injury', 'suspension'] },
  { key: 'return', label: 'Returning', categories: ['return'] },
  { key: 'moves', label: 'Trades & moves', categories: ['trade', 'signing', 'release'] },
];

const CATEGORY_STYLE: Record<LeagueNewsCategory, { icon: keyof typeof Ionicons.glyphMap; color: string }> = {
  trade: { icon: 'swap-horizontal', color: '#7c3aed' },
  signing: { icon: 'create-outline', color: '#2563eb' },
  release: { icon: 'exit-outline', color: '#64748b' },
  injury: { icon: 'medkit', color: '#dc2626' },
  return: { icon: 'fitness', color: '#16a34a' },
  suspension: { icon: 'ban', color: '#b45309' },
  other: { icon: 'newspaper-outline', color: '#475569' },
};

export default function LeagueNewsCarousel() {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [feed, setFeed] = useState<LeagueNewsFeed | null>(null);
  const [filter, setFilter] = useState('all');
  const [width, setWidth] = useState(0);
  const [shown, setShown] = useState<number | null>(null);
  // Pictures that failed to load: show the fallback cover instead.
  const [failed, setFailed] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let cancelled = false;
    getLeagueNews()
      .then(f => {
        if (cancelled) return;
        setFeed(f);
        // Then add pictures to the stories that came without one.
        fillMissingImages(f).then(withImages => !cancelled && setFeed(withImages)).catch(() => undefined);
      })
      .catch(() => !cancelled && setFeed({ top: [], pool: [], updatedAt: null, source: 'player-news' }));
    return () => {
      cancelled = true;
    };
  }, []);

  // Filters draw from the whole pool, not just the top stories, so each one stays full.
  const visible = useMemo(
    () => (feed ? articlesForFilter(feed, FILTERS.find(f => f.key === filter)?.categories ?? null) : []),
    [feed, filter]
  );
  // Columns by the section's width; the lead story spans two, so a page fills whole rows.
  const inner = Math.max(0, width - 32);
  const cols = inner >= 860 ? 3 : inner >= 520 ? 2 : 1;
  const GAP = 14;
  const colW = cols > 1 ? Math.floor((inner - GAP * (cols - 1)) / cols) : inner;
  const firstPage = cols === 1 ? 6 : cols * 3 - 1;
  const limit = shown ?? firstPage;
  useEffect(() => setShown(null), [filter]);
  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map(f => [f.key, feed ? articlesForFilter(feed, f.categories).length : 0])),
    [feed]
  );

  return (
    <View style={styles.section} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      <View style={styles.headerRow}>
        <SectionIcon icon="flash" hue={SECTION_HUES.news} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Around the League</Text>
          {!!feed?.updatedAt && (
            <Text style={styles.updated}>
              Updated {timeAgo(feed.updatedAt).toLowerCase()}
            </Text>
          )}
        </View>
      </View>

      <View style={styles.filters}>
        {FILTERS.map(f => (
          <TouchableOpacity
            key={f.key}
            style={[styles.filter, filter === f.key && styles.filterOn]}
            onPress={() => setFilter(f.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === f.key }}
          >
            <Text style={[styles.filterText, filter === f.key && styles.filterTextOn]}>
              {f.label}{feed && f.categories ? ` ${counts[f.key]}` : ''}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {feed === null ? (
        <View style={styles.loading}><ActivityIndicator /></View>
      ) : visible.length === 0 ? (
        <Text style={styles.empty}>No {filter === 'all' ? '' : 'matching '}news right now.</Text>
      ) : (
        <View>
        <View style={styles.cards}>
          {visible.slice(0, limit).map((a, i) => {
            const cat = CATEGORY_STYLE[a.category] ?? CATEGORY_STYLE.other;
            const lead = i === 0 && cols > 1;
            const compact = cols === 1;
            const imgH = lead ? 220 : 150;
            return (
              <TouchableOpacity
                key={a.id}
                style={[
                  styles.card,
                  compact ? styles.cardRow : { width: lead ? colW * 2 + GAP : colW },
                ]}
                activeOpacity={0.85}
                accessibilityRole="link"
                onPress={() => a.link && Linking.openURL(a.link).catch(() => undefined)}
              >
                {a.image && !failed.has(a.image) ? (
                  <Image
                    source={{ uri: a.image }}
                    style={compact ? styles.thumb : [styles.image, { height: imgH }]}
                    resizeMode="cover"
                    onError={() => setFailed(prev => new Set(prev).add(a.image!))}
                  />
                ) : (
                  // League-wide stories: a neutral cover with the source's name.
                  <View style={compact ? styles.thumb : undefined}>
                    <NewsFallbackCover fallback={{ kind: 'neutral', source: (a as any).source || (feed?.source === 'espn' ? 'ESPN' : 'News') }} height={compact ? 112 : imgH} video={isVideoArticle(a as any)} tint={cat.color} />
                  </View>
                )}
                {isVideoArticle(a as any) && (
                  <View style={[styles.play, compact ? styles.playSmall : { top: imgH / 2 - 22 }]} pointerEvents="none" accessibilityLabel="Video">
                    <Ionicons name="play" size={22} color="#fff" style={{ marginLeft: 3 }} />
                  </View>
                )}
                <View style={[styles.pill, compact && styles.pillSmall, { backgroundColor: cat.color }]}>
                  <Ionicons name={cat.icon} size={11} color="#fff" />
                  <Text style={styles.pillText}>{a.label}</Text>
                </View>
                <View style={[styles.body, compact && styles.bodyRow]}>
                  <Text style={[styles.headline, lead && styles.headlineLead]} numberOfLines={lead ? 2 : 3}>{a.headline}</Text>
                  {!!a.description && !compact && <Text style={styles.description} numberOfLines={lead ? 3 : 2}>{a.description}</Text>}
                  <Text style={styles.meta}>{timeAgo(a.published)}{a.players.length ? ` · ${a.players.slice(0, 2).join(', ')}` : ''}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        {visible.length > limit && (
          <TouchableOpacity style={styles.more} onPress={() => setShown(limit + Math.max(4, cols * 2))} accessibilityRole="button">
            <Text style={styles.moreText}>More stories</Text>
            <Text style={styles.moreCount}>{visible.length - limit}</Text>
            <Ionicons name="chevron-down" size={16} color={colors.text} />
          </TouchableOpacity>
        )}
        </View>
      )}
    </View>
  );
}

const makeStyles = (c: Palette) => ({
  section: { marginTop: 18 },
  headerRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, paddingHorizontal: 16 },
  title: { ...display, fontSize: 30, lineHeight: 32, color: c.text },
  updated: { fontSize: 12, color: c.textMuted, marginTop: 1 },
  filters: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8, paddingHorizontal: 16, marginTop: 12, marginBottom: 16 },
  filter: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  filterOn: { backgroundColor: c.text, borderColor: c.text },
  filterText: { fontSize: 12, fontWeight: '700' as const, color: c.textMuted },
  filterTextOn: { color: c.background },
  loading: { height: 120, alignItems: 'center' as const, justifyContent: 'center' as const },
  empty: { color: c.textMuted, paddingHorizontal: 16, paddingVertical: 20 },
  cards: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 14, paddingHorizontal: 16, paddingBottom: 6 },
  card: { backgroundColor: c.surface, borderRadius: radius.lg, overflow: 'hidden' as const, borderWidth: 1, borderColor: c.border, ...shadowFor(c) },
  cardRow: { width: '100%' as const, flexDirection: 'row' as const, minHeight: 112 },
  image: { width: '100%' as const, height: 150, backgroundColor: c.surfaceMuted },
  thumb: { width: 112, height: '100%' as const, minHeight: 112, backgroundColor: c.surfaceMuted, overflow: 'hidden' as const },
  imagePlaceholder: { alignItems: 'center' as const, justifyContent: 'center' as const },
  play: {
    position: 'absolute' as const,
    top: 70 - 22,
    left: '50%' as const,
    marginLeft: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  playSmall: { top: 34, left: 56 },
  pillSmall: { top: 8, left: 8, paddingHorizontal: 6 },
  pill: { position: 'absolute' as const, top: 10, left: 10, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { color: '#fff', fontSize: 11, fontWeight: '800' as const },
  body: { flex: 1, padding: 14, gap: 6 },
  bodyRow: { padding: 12, gap: 4, justifyContent: 'center' as const },
  headline: { fontSize: 15, fontWeight: '800' as const, color: c.text, lineHeight: 20 },
  headlineLead: { ...display, fontSize: 30, lineHeight: 32, fontWeight: '400' as const, letterSpacing: 0.4 },
  description: { fontSize: 12, color: c.textMuted, lineHeight: 17 },
  meta: { fontSize: 11, color: c.textSubtle, marginTop: 'auto' as const, paddingTop: 2 },
  more: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 8, alignSelf: 'center' as const, marginTop: 16, paddingHorizontal: 18, paddingVertical: 10, minHeight: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  moreText: { fontSize: 14, fontWeight: '800' as const, color: c.text },
  moreCount: { fontSize: 12, fontWeight: '800' as const, color: c.textMuted, backgroundColor: c.surfaceMuted, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 1, overflow: 'hidden' as const },
});
