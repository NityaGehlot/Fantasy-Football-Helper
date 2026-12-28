// services/fantasyWeek.ts
// Load everything the Fantasy screen shows for one league and week.
// League, teams, rosters and players come from Sleeper and are required. Matchups and week
// stats are extras: if they fail (e.g. the stats server isn't reachable from the hosted site),
// the roster still shows instead of the whole screen going blank.

import { getLeague, getLeagueUsers, getMatchups, getPlayers, getRosters } from "./sleeperAPI";
import { getPlayerStatsByWeek } from "./nflApi";

type Deps = {
  getLeague: (id: string) => Promise<any>;
  getLeagueUsers: (id: string) => Promise<any[]>;
  getRosters: (id: string) => Promise<any[]>;
  getPlayers: () => Promise<Record<string, any>>;
  getMatchups: (id: string, week: number) => Promise<any[]>;
  getPlayerStatsByWeek: (week: number, season?: number) => Promise<any[]>;
};

const defaultDeps: Deps = {
  getLeague: id => getLeague(id),
  getLeagueUsers: id => getLeagueUsers(id),
  getRosters: id => getRosters(id),
  getPlayers: () => getPlayers(),
  getMatchups: (id, week) => getMatchups(id, week),
  getPlayerStatsByWeek: (week, season) => getPlayerStatsByWeek(week, season),
};

/** League, teams, rosters, players and matchups: all from Sleeper, so the screen can show fast. */
export async function loadFantasyCore(leagueId: string, week: number, deps: Deps = defaultDeps) {
  const [league, users, rosters, players, matchups] = await Promise.all([
    deps.getLeague(leagueId),
    deps.getLeagueUsers(leagueId),
    deps.getRosters(leagueId),
    deps.getPlayers(),
    deps.getMatchups(leagueId, week).catch(err => {
      console.warn("Matchups unavailable:", err);
      return [] as any[];
    }),
  ]);
  return { league, users, rosters, players, matchups: matchups ?? [] };
}

/** The week's stat rows. They come through the FF Helper server, which can take a minute to wake. */
export async function loadWeekStats(week: number, season: number | undefined, deps: Deps = defaultDeps) {
  try {
    return { stats: (await deps.getPlayerStatsByWeek(week, season)) ?? [], statsError: false };
  } catch (err) {
    console.warn("Week stats unavailable:", err);
    return { stats: [] as any[], statsError: true };
  }
}

export async function loadFantasyWeek(leagueId: string, week: number, season: number | undefined, deps: Deps = defaultDeps) {
  const [core, s] = await Promise.all([loadFantasyCore(leagueId, week, deps), loadWeekStats(week, season, deps)]);
  return { ...core, ...s };
}
