// app/services/nflApi.ts

import AsyncStorage from "@react-native-async-storage/async-storage";
import { getApiBaseUrl, getWakeState, onWakeState } from "./apiBaseUrl";
import { getNFLState, getPlayers } from "./sleeperAPI";
import { createCache, MINUTE } from "./cache";
import { weekRowsTtl } from "../backend/services/statsRows";
import { buildWeekRowsLocally, createServerGate, fetchWithTimeout, weeksToLoad, type WeekStatsDeps } from "./weekStats";

const cache = createCache({ storage: AsyncStorage, prefix: "ffh_nfl_cache_v1:" });

// ESPN scoreboard for one week. Short TTL so live game states stay fresh.
async function getEspnScoreboard(season: number, week: number, seasonType: 2 | 3 = 2): Promise<any> {
  return cache.get(`espn:${season}:${seasonType}:${week}`, 5 * MINUTE, async () => {
    const response = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=${season}&seasontype=${seasonType}&week=${week}`
    );
    if (!response.ok) throw new Error(`Failed to fetch NFL schedule for ${season} week ${week}`);
    return response.json();
  });
}

// Team abbreviations (Sleeper style) that have a game in the given regular-season week.
// Any team missing from the set is on bye.
export async function getTeamsPlayingInWeek(season: number, week: number): Promise<Set<string>> {
  const data = await getEspnScoreboard(season, week);
  const aliases: Record<string, string> = { WSH: "WAS", JAC: "JAX", LA: "LAR" };
  const teams = new Set<string>();
  for (const event of data?.events ?? []) {
    for (const competitor of event?.competitions?.[0]?.competitors ?? []) {
      const abbr = String(competitor?.team?.abbreviation ?? "").toUpperCase();
      if (abbr) teams.add(aliases[abbr] ?? abbr);
    }
  }
  return teams;
}

export type WeekStatus = 'upcoming' | 'in_progress' | 'completed';

// The free server sleeps; when it's slow or asleep the app builds stats itself (GitHub + Sleeper).
const WEEK_TIMEOUT_MS = 6000;
const SEASON_TIMEOUT_MS = 15000;
const serverGate = createServerGate();
onWakeState(s => {
  if (s === "awake") serverGate.markUp();
});
const serverAsleep = () => getWakeState() === "waking";
const localDeps: WeekStatsDeps = {
  fetchFn: (...args) => fetch(...args),
  getState: () => getNFLState(),
  getPlayers: () => getPlayers(),
};

async function fromServer(path: string, timeoutMs: number): Promise<any[] | null> {
  if (!serverGate.shouldTry(serverAsleep())) return null;
  try {
    const res = await fetchWithTimeout(fetch, `${getApiBaseUrl()}${path}`, timeoutMs);
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error("Unexpected stats response");
    return data;
  } catch (err) {
    console.warn(`Stats server unavailable (${path}); loading from GitHub + Sleeper instead:`, (err as any)?.message ?? err);
    serverGate.markDown();
    return null;
  }
}

export async function getPlayerStats() {
  try {
    return await getAllPlayerStats();
  } catch (error) {
    console.error("❌ Failed to load NFL player stats:", error);
    return null;
  }
}

// NFL seasons are labeled by the year they start; Jan-Feb games belong to the previous season
export const getCurrentNFLSeason = (date: Date = new Date()) =>
  date.getMonth() + 1 >= 3 ? date.getFullYear() : date.getFullYear() - 1;

// One week's rows. Weeks with live games refresh every 2 minutes, finished ones every 30.
export async function getPlayerStatsByWeek(week: number, season: number = getCurrentNFLSeason()): Promise<any[]> {
  return cache.get(`weekStats:${season}:${week}`, rows => weekRowsTtl(rows, MINUTE), () => loadPlayerStatsByWeek(week, season));
}

async function loadPlayerStatsByWeek(week: number, season: number): Promise<any[]> {
  const rows = await fromServer(`/player-stats-week/${week}?season=${season}`, WEEK_TIMEOUT_MS);
  return rows ?? buildWeekRowsLocally(week, season, localDeps);
}

// Week status from ESPN game states (pre / in / post).
// seasonType 2 = regular season, 3 = postseason (ESPN postseason weeks: 1 WC, 2 DIV, 3 CONF, 4 Pro Bowl, 5 SB)
export async function getNFLWeekStatus(
  season: number,
  week: number,
  seasonType: 2 | 3 = 2
): Promise<WeekStatus | null> {
  const data = await getEspnScoreboard(season, week, seasonType);
  const states: string[] = (data?.events ?? []).map((e: any) => e?.status?.type?.state);
  if (states.length === 0) return null;
  if (states.every(s => s === 'pre')) return 'upcoming';
  if (states.every(s => s === 'post')) return 'completed';
  return 'in_progress';
}

// Map app weeks (1-18 regular, 19-22 postseason) to ESPN's season type + week
const toEspnWeek = (week: number): { seasonType: 2 | 3; espnWeek: number } =>
  week <= 18
    ? { seasonType: 2, espnWeek: week }
    : { seasonType: 3, espnWeek: ({ 19: 1, 20: 2, 21: 3, 22: 5 } as Record<number, number>)[week] };

// Status of every app week (1-22) for a season. Uses Sleeper's NFL state to narrow down
// which weeks could be unfinished, then asks ESPN only about those.
export async function getSeasonWeekStatuses(season: number): Promise<Record<number, WeekStatus>> {
  const weeks = Array.from({ length: 22 }, (_, i) => i + 1);
  const fill = (status: WeekStatus) =>
    Object.fromEntries(weeks.map(w => [w, status])) as Record<number, WeekStatus>;

  const state = await getNFLState();
  const currentSeason = Number(state?.season);
  if (!currentSeason || season < currentSeason) return fill('completed');
  if (season > currentSeason) return fill('upcoming');

  const seasonType = String(state?.season_type || '').toLowerCase();
  if (seasonType === 'pre') return fill('upcoming');

  const statuses: Record<number, WeekStatus> = {};
  const toCheck: number[] = [];
  const currentWeek = Number(state?.week) || 0;

  weeks.forEach(w => {
    if (seasonType === 'regular') {
      // Sleeper rolls `week` over early, so the current week may not have kicked off yet
      if (w < currentWeek) statuses[w] = 'completed';
      else if (w === currentWeek) toCheck.push(w);
      else statuses[w] = 'upcoming';
    } else {
      // postseason / offseason: regular season is done, check playoff rounds individually
      if (w <= 18) statuses[w] = 'completed';
      else toCheck.push(w);
    }
  });

  await Promise.all(
    toCheck.map(async w => {
      const { seasonType: espnType, espnWeek } = toEspnWeek(w);
      try {
        statuses[w] = (await getNFLWeekStatus(season, espnWeek, espnType)) ?? 'upcoming';
      } catch {
        statuses[w] = 'in_progress';
      }
    })
  );

  return statuses;
}

// All weeks combined (chatbot, trade agent). Falls back to building each week in the app.
export async function getAllPlayerStats(): Promise<any[]> {
  const rows = await fromServer("/player-stats-all-weeks", SEASON_TIMEOUT_MS);
  if (rows) return rows;
  const state = await getNFLState().catch(() => null);
  let season = getCurrentNFLSeason();
  let weeks = weeksToLoad(state, season);
  const first = weeks.length ? await getPlayerStatsByWeek(weeks[0], season).catch(() => []) : [];
  // Before week 1 has stats, the server analyzes last season; do the same.
  if (!first.length) {
    season -= 1;
    weeks = weeksToLoad(state, season);
  }
  const results = await Promise.allSettled(weeks.map(w => getPlayerStatsByWeek(w, season)));
  return results.flatMap(r => (r.status === "fulfilled" ? r.value : []));
}
