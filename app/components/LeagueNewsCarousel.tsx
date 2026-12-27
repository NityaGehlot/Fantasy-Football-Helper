// app/components/LeagueNewsCarousel.tsx
// Horizontally scrolling "Around the League" cards: trades, injuries, returns, signings.

import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image, Linking, ActivityIndicator } from 'react-native';
import SectionIcon, { SECTION_HUES } from './SectionIcon';
import { useHorizontalScroll } from './HorizontalScroller';
import { Ionicons } from './Icon';
import { articlesForFilter, fillMissingImages, getLeagueNews, timeAgo, type LeagueNewsCategory, type LeagueNewsFeed } from '../services/leagueNews';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { isVideoArticle } from '../services/newsDiversity';
import { radius, shadowFor, type Palette } from '../theme';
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
  const { scrollProps, arrows } = useHorizontalScroll(272);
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
  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map(f => [f.key, feed ? articlesForFilter(feed, f.categories).length : 0])),
    [feed]
  );

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <SectionIcon icon="flash" hue={SECTION_HUES.news} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Around the League</Text>
          {!!feed?.updatedAt && (
            <Text style={styles.updated}>
              {feed.source === 'espn' ? 'Live headlines' : 'Player news'} · updated {timeAgo(feed.updatedAt).toLowerCase()}
            </Text>
          )}
        </View>
      </View>

      {/* Filters on the left, the card arrows on the right of the same row */}
      <View style={styles.toolbar}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={styles.filters}>
        {FILTERS.map(f => (
          <TouchableOpacity key={f.key} style={[styles.filter, filter === f.key && styles.filterOn]} onPress={() => setFilter(f.key)}>
            <Text style={[styles.filterText, filter === f.key && styles.filterTextOn]}>
              {f.label}{feed && f.categories ? ` ${counts[f.key]}` : ''}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
        {arrows && <View style={styles.arrows}>{arrows}</View>}
      </View>

      {feed === null ? (
        <View style={styles.loading}><ActivityIndicator /></View>
      ) : visible.length === 0 ? (
        <Text style={styles.empty}>No {filter === 'all' ? '' : 'matching '}news right now.</Text>
      ) : (
        <ScrollView {...scrollProps} contentContainerStyle={styles.cards}>
          {visible.map(a => {
            const cat = CATEGORY_STYLE[a.category] ?? CATEGORY_STYLE.other;
            return (
              <TouchableOpacity
                key={a.id}
                style={styles.card}
                activeOpacity={0.85}
                onPress={() => a.link && Linking.openURL(a.link).catch(() => undefined)}
              >
                {a.image && !failed.has(a.image) ? (
                  <Image
                    source={{ uri: a.image }}
                    style={styles.image}
                    resizeMode="cover"
                    onError={() => setFailed(prev => new Set(prev).add(a.image!))}
                  />
                ) : (
                  // League-wide stories: a neutral cover with the source's name.
                  <NewsFallbackCover fallback={{ kind: 'neutral', source: (a as any).source || (feed?.source === 'espn' ? 'ESPN' : 'News') }} height={140} video={isVideoArticle(a as any)} tint={cat.color} />
                )}
                {isVideoArticle(a as any) && (
                  <View style={styles.play} pointerEvents="none" accessibilityLabel="Video">
                    <Ionicons name="play" size={22} color="#fff" style={{ marginLeft: 3 }} />
                  </View>
                )}
                <View style={[styles.pill, { backgroundColor: cat.color }]}>
                  <Ionicons name={cat.icon} size={11} color="#fff" />
                  <Text style={styles.pillText}>{a.label}</Text>
                </View>
                <View style={styles.body}>
                  <Text style={styles.headline} numberOfLines={3}>{a.headline}</Text>
                  {!!a.description && <Text style={styles.description} numberOfLines={2}>{a.description}</Text>}
                  <Text style={styles.meta}>{timeAgo(a.published)}{a.players.length ? ` · ${a.players.slice(0, 2).join(', ')}` : ''}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const makeStyles = (c: Palette) => ({
  section: { marginTop: 18 },
  headerRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, paddingHorizontal: 16 },
  title: { fontSize: 20, fontWeight: '800' as const, color: c.text },
  updated: { fontSize: 12, color: c.textMuted, marginTop: 1 },
  toolbar: { flexDirection: 'row' as const, alignItems: 'center' as const, marginTop: 10, marginBottom: 12 },
  arrows: { paddingRight: 16, paddingLeft: 8 },
  filters: { gap: 8, paddingHorizontal: 16 },
  filter: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  filterOn: { backgroundColor: c.text, borderColor: c.text },
  filterText: { fontSize: 12, fontWeight: '700' as const, color: c.textMuted },
  filterTextOn: { color: c.background },
  loading: { height: 120, alignItems: 'center' as const, justifyContent: 'center' as const },
  empty: { color: c.textMuted, paddingHorizontal: 16, paddingVertical: 20 },
  cards: { gap: 12, paddingHorizontal: 16, paddingBottom: 6 },
  card: { width: 260, backgroundColor: c.surface, borderRadius: radius.lg, overflow: 'hidden' as const, borderWidth: 1, borderColor: c.border, ...shadowFor(c) },
  image: { width: '100%' as const, height: 140, backgroundColor: c.surfaceMuted },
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
  pill: { position: 'absolute' as const, top: 10, left: 10, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { color: '#fff', fontSize: 11, fontWeight: '800' as const },
  body: { padding: 12, gap: 4 },
  headline: { fontSize: 15, fontWeight: '800' as const, color: c.text, lineHeight: 20 },
  description: { fontSize: 12, color: c.textMuted, lineHeight: 17 },
  meta: { fontSize: 11, color: c.textSubtle, marginTop: 2 },
});
