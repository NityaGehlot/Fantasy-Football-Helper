// app/services/teamStats.ts
// Pure math for the Team page: per-game team profile, league ranks, player usage, leaders,
// fantasy split, depth chart groups and the game log. Data comes from Sleeper (team, defense
// and player stats; depth chart) and ESPN (standings, schedule) — see teamPageData.ts.

type Stats = Record<string, number | null | undefined>;
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const div = (a: number | null, b: number | null): number | null => (a == null || !b ? null : a / b);
const add = (...xs: (number | null)[]): number | null => (xs.every(x => x == null) ? null : xs.reduce<number>((s, x) => s + (x ?? 0), 0));

/** ESPN and Sleeper spell a few teams differently. */
export const toSleeperTeam = (abbr: string) => ({ WSH: 'WAS' } as Record<string, string>)[abbr] ?? abbr;

export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}

/** 1 + number of teams strictly better, so ties share a rank (same rule as defense rankings). */
export function rankTeams(values: Record<string, number | null | undefined>, higherIsBetter: boolean): Record<string, number> {
  const known = Object.entries(values).filter((e): e is [string, number] => num(e[1]) != null);
  const out: Record<string, number> = {};
  for (const [team, v] of known) out[team] = 1 + known.filter(([, o]) => (higherIsBetter ? o > v : o < v)).length;
  return out;
}

export type RankTier = 'top' | 'mid' | 'low';
export const rankTier = (rank: number): RankTier => (rank <= 8 ? 'top' : rank >= 25 ? 'low' : 'mid');

export type MetricGroup = 'offense' | 'defense' | 'special';
export type Metric = { key: string; label: string; group: MetricGroup; value: number | null; display: string; higherIsBetter: boolean };
export type RankedMetric = Metric & { rank: number | null };
export type Standing = { wins: number; losses: number; ties: number; pointsFor: number; pointsAgainst: number };

const fmt = (v: number | null, kind: 'one' | 'int' | 'pct') =>
  v == null ? '—' : kind === 'pct' ? `${(v * 100).toFixed(1)}%` : kind === 'int' ? String(Math.round(v)) : v.toFixed(1);

/**
 * One team's numbers, per game where it matters. Sleeper's season percentage fields are sums of
 * weekly rates (e.g. down_3_pct 656), so every rate is recomputed from attempts and conversions.
 */
export function teamProfile(team: Stats, def: Stats, standing: Standing | null): Metric[] {
  const gp = num(team.gp) ?? num(def.gp) ?? (standing ? standing.wins + standing.losses + standing.ties : null);
  const pg = (v: unknown) => div(num(v), gp);
  const m = (key: string, label: string, group: MetricGroup, value: number | null, kind: 'one' | 'int' | 'pct', higherIsBetter = true): Metric =>
    ({ key, label, group, value, display: fmt(value, kind), higherIsBetter });
  const takeaways = add(num(def.int), num(def.fum_rec));
  const giveaways = add(num(team.fum_lost), num(team.pass_int));
  return [
    m('points_for', 'Points per game', 'offense', standing ? div(standing.pointsFor, gp) : null, 'one'),
    m('total_yards', 'Yards per game', 'offense', pg(team.off_yd), 'one'),
    m('pass_yards', 'Pass yards per game', 'offense', pg(team.pass_yd), 'one'),
    m('rush_yards', 'Rush yards per game', 'offense', pg(team.rush_yd), 'one'),
    m('third_down', '3rd down', 'offense', div(num(team.down_3_conv), num(team.down_3_att)), 'pct'),
    m('red_zone', 'Red zone TD rate', 'offense', div(num(team.rz_conv), num(team.rz_att)), 'pct'),
    m('giveaways', 'Giveaways', 'offense', giveaways, 'int', false),
    m('sacks_taken', 'Sacks taken', 'offense', num(team.pass_sack), 'int', false),
    m('points_against', 'Points allowed per game', 'defense', standing ? div(standing.pointsAgainst, gp) : null, 'one', false),
    m('yards_allowed', 'Yards allowed per game', 'defense', pg(team.opp_off_yd ?? def.yds_allow), 'one', false),
    m('sacks', 'Sacks', 'defense', num(def.sack), 'int'),
    m('takeaways', 'Takeaways', 'defense', takeaways, 'int'),
    m('def_tds', 'Defensive TDs', 'defense', num(def.def_td), 'int'),
    m('fg_pct', 'Field goals', 'special', div(num(team.fgm), num(team.fga)), 'pct'),
    m('kick_return', 'Kick return avg', 'special', num(team.kr_ypa), 'one'),
    m('punt_return', 'Punt return avg', 'special', num(team.pr_ypa), 'one'),
    m('penalty_yards', 'Penalty yards per game', 'special', pg(team.penalty_yd), 'one', false),
  ];
}

/** This team's metrics, each with its rank among every team in `all`. */
export function rankProfile(all: Record<string, Metric[]>, team: string): RankedMetric[] {
  const mine = all[team] ?? [];
  return mine.map(metric => {
    const values = Object.fromEntries(Object.entries(all).map(([t, ms]) => [t, ms.find(x => x.key === metric.key)?.value ?? null]));
    return { ...metric, rank: rankTeams(values, metric.higherIsBetter)[team] ?? null };
  });
}

export type UsageRow = {
  id: string; name: string; position: string; gp: number;
  snapShare: number | null; targetShare: number | null; carryShare: number | null;
  points: number; stats: Stats;
};

/** This team's players who played, most fantasy points first, with their share of team volume. */
export function usageRows(rows: any[], team: string, teamTotals: Stats): UsageRow[] {
  return rows
    .filter(r => r?.team === team && (num(r?.stats?.gp) ?? 0) > 0)
    .map(r => {
      const s: Stats = r.stats ?? {};
      const p = r.player ?? {};
      const tgt = num(s.rec_tgt), car = num(s.rush_att);
      return {
        id: String(r.player_id),
        name: [p.first_name, p.last_name].filter(Boolean).join(' ') || String(r.player_id),
        position: String(p.position ?? p.fantasy_positions?.[0] ?? ''),
        gp: num(s.gp) ?? 0,
        snapShare: div(num(s.off_snp), num(s.tm_off_snp)),
        targetShare: tgt ? div(tgt, num(teamTotals.rec_tgt)) : null,
        carryShare: car ? div(car, num(teamTotals.rush_att)) : null,
        points: num(s.pts_ppr) ?? 0,
        stats: s,
      };
    })
    .sort((a, b) => b.points - a.points);
}

export type Leader = { key: string; label: string; id: string; name: string; position: string; value: number };
const LEADER_KEYS: [string, string][] = [['pass_yd', 'Passing yards'], ['rush_yd', 'Rushing yards'], ['rec_yd', 'Receiving yards'], ['idp_tkl', 'Tackles'], ['idp_sack', 'Sacks']];

export function teamLeaders(rows: UsageRow[]): Leader[] {
  const out: Leader[] = [];
  for (const [key, label] of LEADER_KEYS) {
    let best: UsageRow | null = null;
    for (const r of rows) if ((num(r.stats[key]) ?? 0) > (best ? num(best.stats[key]) ?? 0 : 0)) best = r;
    if (best) out.push({ key, label, id: best.id, name: best.name, position: best.position, value: num(best.stats[key]) ?? 0 });
  }
  return out;
}

const SPLIT_POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K'];

/** Fantasy points (PPR) by position group, biggest first. */
export function fantasySplit(rows: UsageRow[]): { position: string; points: number; share: number }[] {
  const by = new Map<string, number>();
  for (const r of rows) if (SPLIT_POSITIONS.includes(r.position)) by.set(r.position, (by.get(r.position) ?? 0) + r.points);
  const total = [...by.values()].reduce((a, b) => a + b, 0);
  return [...by.entries()]
    .filter(([, p]) => p > 0)
    .map(([position, points]) => ({ position, points, share: total ? points / total : 0 }))
    .sort((a, b) => b.points - a.points);
}

const DEPTH_ORDER: { title: string; slots: string[] }[] = [
  { title: 'Offense', slots: ['QB', 'RB', 'WR1', 'WR2', 'WR3', 'TE', 'OL'] },
  { title: 'Defense', slots: ['LDE', 'LDT', 'RDT', 'RDE', 'LOLB', 'MLB', 'ROLB', 'LB', 'LCB', 'RCB', 'NB', 'SS', 'FS', 'DB'] },
  { title: 'Special teams', slots: ['K', 'P', 'LS'] },
];
const SLOT_DEPTH: Record<string, number> = { OL: 5 };

export type DepthGroup = { title: string; slots: { slot: string; players: { id: string; name: string }[] }[] };

/** Sleeper's depth chart in football order; up to 3 deep (5 for the offensive line). */
export function depthGroups(depth: Record<string, string[]>, players: Record<string, any>): DepthGroup[] {
  return DEPTH_ORDER.map(({ title, slots }) => ({
    title,
    slots: slots
      .filter(s => (depth?.[s] ?? []).length > 0)
      .map(slot => ({
        slot,
        players: depth[slot].slice(0, SLOT_DEPTH[slot] ?? 3).map(id => ({ id: String(id), name: players?.[id]?.full_name ?? String(id) })),
      })),
  })).filter(g => g.slots.length > 0);
}

export type GameRow = {
  week: number; opponent: string; home: boolean; us: number | null; them: number | null;
  result: 'W' | 'L' | 'T' | null; defPoints: number | null; sacks: number | null; takeaways: number | null;
};

/** ESPN schedule events joined with the team defense's weekly Sleeper stats (keyed by week). */
export function gameLog(events: any[], defWeekly: Record<string, any>, team: string): GameRow[] {
  const rows: GameRow[] = [];
  for (const ev of events ?? []) {
    const comp = ev?.competitions?.[0];
    const sides = comp?.competitors ?? [];
    const me = sides.find((c: any) => toSleeperTeam(c?.team?.abbreviation ?? '') === team);
    const opp = sides.find((c: any) => c !== me);
    const week = num(ev?.week?.number);
    if (!me || !opp || week == null) continue;
    const done = !!comp?.status?.type?.completed;
    const us = done ? num(me.score?.value ?? Number(me.score)) : null;
    const them = done ? num(opp.score?.value ?? Number(opp.score)) : null;
    const d = defWeekly?.[String(week)]?.stats ?? null;
    rows.push({
      week,
      opponent: toSleeperTeam(opp.team?.abbreviation ?? ''),
      home: me.homeAway === 'home',
      us, them,
      result: us == null || them == null ? null : us > them ? 'W' : us < them ? 'L' : 'T',
      defPoints: d ? num(d.pts_ppr) : null,
      // Sleeper leaves out zero stats, so a played week with no sacks has no "sack" key.
      sacks: d ? num(d.sack) ?? 0 : null,
      takeaways: d ? (num(d.int) ?? 0) + (num(d.fum_rec) ?? 0) : null,
    });
  }
  return rows.sort((a, b) => a.week - b.week);
}

/**
 * Adds up weekly Sleeper rows for one team. Weekly rows carry the team the player was on that
 * week, so a traded player only counts for games he played here.
 */
export function sumWeeks(weeks: any[][], team: string): { players: any[]; teamTotals: Stats } {
  const teamTotals: Stats = {};
  const byPlayer = new Map<string, any>();
  const addInto = (into: Stats, s: Stats) => {
    for (const [k, v] of Object.entries(s ?? {})) if (num(v) != null && !/rank|pct|_ypa|_ypr|_ypt|_lng/.test(k)) into[k] = (num(into[k]) ?? 0) + (v as number);
  };
  for (const rows of weeks) {
    for (const r of rows ?? []) {
      if (r?.team !== team) continue;
      if (String(r.player_id) === `TEAM_${team}`) { addInto(teamTotals, r.stats); continue; }
      const id = String(r.player_id);
      const cur = byPlayer.get(id) ?? { player_id: id, team, player: r.player, stats: {} };
      addInto(cur.stats, r.stats);
      byPlayer.set(id, cur);
    }
  }
  return { players: [...byPlayer.values()], teamTotals };
}

// "Luther Burden III" -> "L. Burden III", for narrow tables.
export function shortName(name: string): string {
  const parts = String(name || '').trim().split(/\s+/);
  if (parts.length < 2) return name;
  return `${parts[0][0]}. ${parts.slice(1).join(' ')}`;
}

