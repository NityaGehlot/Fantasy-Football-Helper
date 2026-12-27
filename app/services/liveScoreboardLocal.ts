// app/services/liveScoreboardLocal.ts
// The live scoreboard built in the browser, straight from Sleeper and ESPN (both allow it).
// Used when the backend isn't reachable, which includes the hosted GitHub Pages site, so live
// stat lines, game clocks and win odds still show during games. Same math as the backend.

import { buildLiveSide, winProbability } from '../backend/services/liveMatchup';
import { parseScoreboardEvent, toStatRows, type GameState } from '../backend/services/liveShared';
import type { LiveScoreboard } from './liveMatchup';

const SLEEPER_ROOT = 'https://api.sleeper.com';
const ESPN_SCOREBOARD = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard';
const POSITION_QS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'].map(p => `position[]=${p}`).join('&');

export type LocalDeps = {
  getLeague: (leagueId: string) => Promise<any>;
  getLeagueUsers: (leagueId: string) => Promise<any[]>;
  getRosters: (leagueId: string) => Promise<any[]>;
  getMatchups: (leagueId: string, week: number) => Promise<any[]>;
  getPlayers: () => Promise<Record<string, any>>;
  fetchJson: (url: string) => Promise<any>;
};

// The app's cached Sleeper calls (matchups are forced fresh, since points change every play).
// Loaded lazily so tests can pass their own deps without the app's storage modules.
function appDeps(): LocalDeps {
  const api = require('./sleeperAPI') as typeof import('./sleeperAPI');
  return {
    getLeague: id => api.getLeague(id),
    getLeagueUsers: id => api.getLeagueUsers(id),
    getRosters: id => api.getRosters(id),
    getMatchups: (id, week) => api.getMatchups(id, week, { force: true }),
    getPlayers: () => api.getPlayers(),
    fetchJson: async url => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status} from ${url}`);
      return res.json();
    },
  };
}

const statMap = (data: any): Record<string, any> =>
  Object.fromEntries(toStatRows(data).map(r => [r.id, r.stats]));

export async function buildLiveScoreboardLocal(
  leagueId: string,
  rosterId: number,
  week: number,
  deps: LocalDeps = appDeps()
): Promise<LiveScoreboard> {
  const league = await deps.getLeague(leagueId);
  const season = Number(league?.season) || new Date().getFullYear();

  const [users, rosters, matchups, players, projections, stats, games] = await Promise.all([
    deps.getLeagueUsers(leagueId).catch(() => []),
    deps.getRosters(leagueId),
    deps.getMatchups(leagueId, week),
    deps.getPlayers(),
    deps.fetchJson(`${SLEEPER_ROOT}/projections/nfl/${season}/${week}?season_type=regular&${POSITION_QS}`).then(statMap).catch(() => ({})),
    deps.fetchJson(`${SLEEPER_ROOT}/stats/nfl/${season}/${week}?season_type=regular&${POSITION_QS}`).then(statMap).catch(() => ({})),
    deps
      .fetchJson(`${ESPN_SCOREBOARD}?dates=${season}&seasontype=2&week=${week}`)
      .then((data: any) => {
        const map = new Map<string, GameState>();
        for (const event of data?.events ?? []) for (const g of parseScoreboardEvent(event)) if (g.team) map.set(g.team, g);
        return map;
      })
      .catch(() => null),
  ]);

  const mine = (matchups ?? []).find((m: any) => Number(m.roster_id) === Number(rosterId));
  if (!mine) throw new Error(`No week ${week} matchup found for roster ${rosterId}`);
  const theirs = mine.matchup_id
    ? (matchups ?? []).find((m: any) => m.matchup_id === mine.matchup_id && Number(m.roster_id) !== Number(rosterId))
    : null;

  const teamName = (rid: number) => {
    const roster = (rosters ?? []).find((r: any) => Number(r.roster_id) === rid);
    const user = (users ?? []).find((u: any) => String(u.user_id) === String(roster?.owner_id));
    return String(user?.metadata?.team_name || user?.display_name || `Team ${rid}`);
  };

  const side = (m: any) =>
    buildLiveSide({
      matchup: m,
      teamName: teamName(Number(m.roster_id)),
      rosterPositions: league?.roster_positions ?? [],
      players,
      projections,
      stats,
      games,
      receptionPoints: league?.scoring_settings ?? 1,
      // The backend also has season averages to fall back on; Sleeper's projection covers almost everyone
      fallbackProjection: () => 0,
    });

  const a = side(mine);
  const b = theirs ? side(theirs) : null;
  const all = [...a.starters, ...(b?.starters ?? [])];
  const p = b ? winProbability(a, b) : 1;

  return {
    season,
    week,
    updatedAt: new Date().toISOString(),
    scheduleKnown: !!games && games.size > 0,
    isLive: all.some(pl => pl.game.state === 'in'),
    isFinal: !!games && games.size > 0 && all.every(pl => pl.fractionRemaining === 0),
    me: { ...a, winProbability: p },
    opponent: b ? { ...b, winProbability: 1 - p } : null,
  } as LiveScoreboard;
}
