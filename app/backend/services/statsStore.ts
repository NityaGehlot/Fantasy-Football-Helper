// app/backend/services/statsStore.ts
// Loads weekly stat files from the nfl-data repo with caching, so the chatbot and the
// trade agent don't re-download 44 files from GitHub on every request. The row logic lives in
// statsRows.ts, which the app shares for when this server is asleep.

import fetch from "node-fetch";
import { createTtlCache, MINUTE } from "../utils/ttlCache";
import { getCurrentNFLSeason } from "../utils/season";
import { getAllPlayers, getNflState, getWeekStatLines } from "./sleeperServer";
import {
  STATS_MIN_WEEK, STATS_MAX_WEEK, offenseUrl, defenseUrl, normalizeRows, combineWeekRows,
  sleeperLinesToRows, weekHasStartedFor, weekRowsTtl,
} from "./statsRows";

export {
  STATS_MIN_WEEK, STATS_MAX_WEEK, normalizeRows, teamsMissingGames, fillUnfinishedGames, sleeperLineToRow,
  combineWeekRows,
} from "./statsRows";

const cache = createTtlCache();

async function fetchRows(url: string, season: number, kind: "offense" | "defense"): Promise<any[] | null> {
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`);
  return normalizeRows(await res.json(), season, kind);
}

// Offense + defense rows for one week. Weeks with live games refresh every 2 minutes,
// finished ones every 30 (so a newly published nfl-data file shows up soon).
export async function getWeekRows(week: number, season: number): Promise<any[]> {
  if (!Number.isFinite(week) || week < STATS_MIN_WEEK || week > STATS_MAX_WEEK) {
    throw new Error(`Week must be between ${STATS_MIN_WEEK} and ${STATS_MAX_WEEK}`);
  }
  return cache.get(`week:${season}:${week}`, rows => weekRowsTtl(rows, MINUTE), async () => {
    const [offense, defense] = await Promise.all([
      fetchRows(offenseUrl(week, season), season, "offense"),
      fetchRows(defenseUrl(week, season), season, "defense").catch(() => null),
    ]);
    return combineWeekRows(offense, defense, () =>
      sleeperWeekRows(week, season).catch(err => {
        console.warn(`⚠️ Sleeper stats for ${season} week ${week} unavailable:`, err?.message ?? err);
        return [] as any[];
      })
    );
  });
}

async function sleeperWeekRows(week: number, season: number): Promise<any[]> {
  const state = await getNflState().catch(() => null);
  if (!weekHasStartedFor(state, week, season)) return [];
  const [lines, players] = await Promise.all([
    getWeekStatLines(season, week),
    getAllPlayers().catch(() => ({} as Record<string, any>)),
  ]);
  return sleeperLinesToRows(lines, players, season, week);
}

export async function getSeasonRows(season: number): Promise<any[]> {
  const weeks = Array.from({ length: STATS_MAX_WEEK - STATS_MIN_WEEK + 1 }, (_, i) => STATS_MIN_WEEK + i);
  const results = await Promise.allSettled(weeks.map(week => getWeekRows(week, season)));
  return results.flatMap((r, i) => {
    if (r.status === "fulfilled") return r.value;
    console.warn(`⚠️ Could not load ${season} week ${weeks[i]}:`, r.reason?.message ?? r.reason);
    return [];
  });
}

// The season the app should analyze: the current NFL season if any of its weeks are
// published yet, otherwise last season (offseason / before week 1 stats exist).
export async function resolveStatsSeason(requested?: unknown): Promise<number> {
  const asNumber = Number(requested);
  if (Number.isInteger(asNumber) && asNumber >= 1999 && asNumber <= 2100) return asNumber;

  const current = getCurrentNFLSeason();
  const week1 = await getWeekRows(1, current).catch(() => []);
  return week1.length > 0 ? current : current - 1;
}

export function latestWeekWithData(rows: any[]): number {
  const weeks = rows.filter(r => Number(r.fantasy_points_ppr) !== 0).map(r => Number(r.week));
  return weeks.length ? Math.min(Math.max(...weeks), STATS_MAX_WEEK) : 1;
}
