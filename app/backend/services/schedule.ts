// app/backend/services/schedule.ts
// Which NFL teams play in a given week (teams missing from the list are on bye).

import fetch from "node-fetch";
import { createTtlCache, MINUTE } from "../utils/ttlCache";
import { normalizeTeam } from "../utils/names";

// Overridable for local testing.
const ESPN_SITE_API = process.env.ESPN_SITE_API || "https://site.api.espn.com/apis/site/v2/sports/football/nfl";

const cache = createTtlCache();

export async function getTeamsPlaying(season: number, week: number): Promise<Set<string>> {
  return cache.get(`teams:${season}:${week}`, 30 * MINUTE, async () => {
    const url = `${ESPN_SITE_API}/scoreboard?dates=${season}&seasontype=2&week=${week}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch NFL schedule for week ${week}`);
    const data = (await res.json()) as any;
    const teams = new Set<string>();
    for (const event of data?.events ?? []) {
      for (const c of event?.competitions?.[0]?.competitors ?? []) {
        const abbr = normalizeTeam(c?.team?.abbreviation);
        if (abbr) teams.add(abbr);
      }
    }
    return teams;
  });
}

export type { GameState } from "./liveShared";
export { parseScoreboardEvent } from "./liveShared";
import { parseScoreboardEvent, type GameState } from "./liveShared";

// Live game states for a week, keyed by team. Short TTL so clocks stay current.
export async function getGameStates(season: number, week: number): Promise<Map<string, GameState>> {
  return cache.get(`games:${season}:${week}`, 30 * 1000, async () => {
    const url = `${ESPN_SITE_API}/scoreboard?dates=${season}&seasontype=2&week=${week}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch NFL scoreboard for week ${week}`);
    const data = (await res.json()) as any;
    const map = new Map<string, GameState>();
    for (const event of data?.events ?? []) {
      for (const g of parseScoreboardEvent(event)) if (g.team) map.set(g.team, g);
    }
    return map;
  });
}
