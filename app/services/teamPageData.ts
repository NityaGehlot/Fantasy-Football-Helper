// app/services/teamPageData.ts
// Loads everything the Team page shows. Sleeper: team, defense and player stats (season or week),
// depth chart, team info. ESPN: standings (record, points for/against) and the team's schedule.
// Big payloads stay in memory only (not saved to storage).

import { createCache, MINUTE, HOUR } from './cache';
import { getNFLState, getPlayersFromGithub } from './sleeperAPI';
import {
  depthGroups, gameLog, rankProfile, sumWeeks, teamLeaders, teamProfile, toSleeperTeam, usageRows, fantasySplit,
  type DepthGroup, type GameRow, type Leader, type Metric, type RankedMetric, type Standing, type UsageRow,
} from './teamStats';

const cache = createCache({ prefix: 'ffh_team_page_v1:' });
const SLEEPER = 'https://api.sleeper.com';
const SLEEPER_APP = 'https://api.sleeper.app';
const ESPN = 'https://site.api.espn.com/apis';
const OFFENSE = ['QB', 'RB', 'WR', 'TE', 'K'];
const IDP = ['DL', 'LB', 'DB'];

async function json(url: string): Promise<any> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}
const positions = (ps: string[]) => ps.map(p => `position[]=${p}`).join('&');

const seasonStats = (season: string, ps: string[]) =>
  cache.get(`season:${season}:${ps.join(',')}`, 30 * MINUTE, () => json(`${SLEEPER}/stats/nfl/${season}?season_type=regular&${positions(ps)}`));
const weekStats = (season: string, week: number) =>
  cache.get(`week:${season}:${week}`, 30 * MINUTE, () => json(`${SLEEPER}/stats/nfl/${season}/${week}?season_type=regular&${positions(['TEAM', ...OFFENSE, ...IDP])}`));

export type TeamInfo = {
  team: string; name: string; city: string; color: string; color2: string;
  coach: string | null; offScheme: string | null; defScheme: string | null; division: string | null; bye: number | null;
};

export async function getTeamInfo(team: string): Promise<TeamInfo> {
  const list: any[] = await cache.get('teams', 12 * HOUR, () => json(`${SLEEPER}/teams/nfl`));
  const t = list.find(x => x?.team === team) ?? {};
  const m = t.metadata ?? {};
  return {
    team,
    name: m.full_name ?? team,
    city: m.city ?? '',
    color: `#${m.color1 ?? '5140e0'}`,
    color2: `#${m.color2 ?? 'ffffff'}`,
    coach: m.head_coach ?? null,
    offScheme: m.off_scheme ?? null,
    defScheme: m.def_scheme ?? null,
    division: m.division ?? null,
    bye: m.bye_week ? Number(m.bye_week) : null,
  };
}

export type TeamRecord = Standing & { summary: string | null; standing: string | null; streak: string | null };

async function standingsByTeam(): Promise<Record<string, TeamRecord>> {
  const data = await cache.get('standings', 30 * MINUTE, () => json(`${ESPN}/v2/sports/football/nfl/standings`));
  const out: Record<string, TeamRecord> = {};
  const walk = (n: any) => {
    (n?.children ?? []).forEach(walk);
    for (const e of n?.standings?.entries ?? []) {
      const stat = (name: string) => e.stats?.find((s: any) => s.name === name);
      const v = (name: string) => Number(stat(name)?.value ?? stat(name)?.displayValue ?? 0);
      out[toSleeperTeam(e.team?.abbreviation ?? '')] = {
        wins: v('wins'), losses: v('losses'), ties: v('ties'), pointsFor: v('pointsFor'), pointsAgainst: v('pointsAgainst'),
        summary: stat('overall')?.displayValue ?? null, standing: null, streak: stat('streak')?.displayValue ?? null,
      };
    }
  };
  walk(data);
  return out;
}

export type TeamOverview = {
  info: TeamInfo;
  record: TeamRecord | null;
  defenseRank: number | null;
  metrics: RankedMetric[];
  games: GameRow[];
};

/** Header, ranked team profile and game log. */
export async function getTeamOverview(team: string): Promise<TeamOverview> {
  const state = await getNFLState();
  const season = String(state?.season ?? new Date().getFullYear());
  const [info, standings, teams, defs, defWeekly, schedule] = await Promise.all([
    getTeamInfo(team),
    standingsByTeam().catch(() => ({} as Record<string, TeamRecord>)),
    seasonStats(season, ['TEAM']),
    seasonStats(season, ['DEF']),
    cache.get(`defweekly:${season}:${team}`, 30 * MINUTE, () => json(`${SLEEPER}/stats/nfl/player/${team}?season_type=regular&season=${season}&grouping=week`)).catch(() => ({})),
    cache.get(`schedule:${team}`, 30 * MINUTE, () => json(`${ESPN}/site/v2/sports/football/nfl/teams/${team.toLowerCase()}/schedule`)).catch(() => null),
  ]);
  const teamRow = (t: string) => (teams as any[]).find(r => r?.player_id === `TEAM_${t}`)?.stats ?? {};
  const defRow = (t: string) => (defs as any[]).find(r => String(r?.player_id) === t);
  const all: Record<string, Metric[]> = {};
  for (const r of teams as any[]) {
    const t = String(r?.player_id ?? '').replace('TEAM_', '');
    if (t) all[t] = teamProfile(teamRow(t), defRow(t)?.stats ?? {}, standings[t] ?? null);
  }
  const record = standings[team] ? { ...standings[team], standing: schedule?.team?.standingSummary ?? null } : null;
  const rank = Number(defRow(team)?.stats?.pos_rank_ppr);
  return {
    info,
    record,
    defenseRank: Number.isFinite(rank) && rank < 100 ? rank : null,
    metrics: rankProfile(all, team),
    games: gameLog(schedule?.events ?? [], defWeekly ?? {}, team),
  };
}

export type UsageScope = 'season' | 'last4';
export type TeamPlayers = { rows: UsageRow[]; leaders: Leader[]; split: { position: string; points: number; share: number }[]; weeks: number[] | null };

/** Players with usage shares, for the season or the team's last 4 games. */
export async function getTeamPlayers(team: string, scope: UsageScope): Promise<TeamPlayers> {
  const state = await getNFLState();
  const season = String(state?.season ?? new Date().getFullYear());
  let players: any[];
  let totals: Record<string, any>;
  let weeks: number[] | null = null;
  if (scope === 'season') {
    const [teams, off, idp] = await Promise.all([seasonStats(season, ['TEAM']), seasonStats(season, OFFENSE), seasonStats(season, IDP)]);
    totals = (teams as any[]).find(r => r?.player_id === `TEAM_${team}`)?.stats ?? {};
    players = [...(off as any[]), ...(idp as any[])];
  } else {
    // The last 4 weeks this team actually played (skips the bye).
    const defWeekly: Record<string, any> = await cache
      .get(`defweekly:${season}:${team}`, 30 * MINUTE, () => json(`${SLEEPER}/stats/nfl/player/${team}?season_type=regular&season=${season}&grouping=week`))
      .catch(() => ({}));
    weeks = Object.entries(defWeekly ?? {})
      .filter(([, v]) => v?.stats?.gp)
      .map(([w]) => Number(w))
      .sort((a, b) => b - a)
      .slice(0, 4)
      .sort((a, b) => a - b);
    const summed = sumWeeks(await Promise.all(weeks.map(w => weekStats(season, w))), team);
    players = summed.players;
    totals = summed.teamTotals;
  }
  const rows = usageRows(players, team, totals);
  return { rows, leaders: teamLeaders(rows), split: fantasySplit(rows), weeks };
}

export async function getTeamDepth(team: string): Promise<DepthGroup[]> {
  const [depth, players] = await Promise.all([
    cache.get(`depth:${team}`, 6 * HOUR, () => json(`${SLEEPER_APP}/players/nfl/${team}/depth_chart`)),
    getPlayersFromGithub(),
  ]);
  return depthGroups(depth ?? {}, players ?? {});
}
