// app/services/weekStats.ts
// Weekly stat rows for the app. The server normally serves them, but the free server sleeps and
// takes about a minute to wake, so the app doesn't wait on it: after a short timeout (or while
// it's known to be asleep) it builds the same rows itself from nfl-data's files on GitHub,
// filling games those files don't have yet (live or just finished) from Sleeper.

import {
  STATS_MAX_WEEK,
  STATS_MIN_WEEK,
  combineWeekRows,
  defenseUrl,
  normalizeRows,
  offenseUrl,
  sleeperLinesToRows,
  weekHasStartedFor,
} from '../backend/services/statsRows';

const SLEEPER_STATS_ROOTS = ['https://api.sleeper.app', 'https://api.sleeper.com'];
const POSITION_QS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'].map(p => `position[]=${p}`).join('&');

export type WeekStatsDeps = {
  fetchFn: typeof fetch;
  getState: () => Promise<any>;
  getPlayers: () => Promise<Record<string, any>>;
};

/** fetch that gives up after `ms` (the sleeping server otherwise holds the request ~60 s). */
export async function fetchWithTimeout(fetchFn: typeof fetch, url: string, ms: number): Promise<Response> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer: any;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctrl?.abort();
      reject(new Error(`Timed out after ${ms} ms`));
    }, ms);
  });
  try {
    return await Promise.race([fetchFn(url, ctrl ? { signal: ctrl.signal } : undefined), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFileRows(deps: WeekStatsDeps, url: string, season: number, kind: 'offense' | 'defense'): Promise<any[] | null> {
  const res = await deps.fetchFn(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`);
  return normalizeRows(await res.json(), season, kind);
}

async function sleeperRows(deps: WeekStatsDeps, week: number, season: number): Promise<any[]> {
  const state = await deps.getState().catch(() => null);
  if (!weekHasStartedFor(state, week, season)) return [];
  let lines: any[] | null = null;
  for (const root of SLEEPER_STATS_ROOTS) {
    try {
      const res = await deps.fetchFn(`${root}/stats/nfl/${season}/${week}?season_type=regular&${POSITION_QS}`);
      if (!res.ok) continue;
      const data = await res.json();
      lines = Array.isArray(data) ? data : [];
      break;
    } catch {
      // try the other Sleeper host
    }
  }
  if (!lines) throw new Error('Sleeper stats unavailable');
  const players = await deps.getPlayers().catch(() => ({}));
  return sleeperLinesToRows(lines, players, season, week);
}

/** The server's /player-stats-week rows, built in the app. */
export async function buildWeekRowsLocally(week: number, season: number, deps: WeekStatsDeps): Promise<any[]> {
  if (!Number.isFinite(week) || week < STATS_MIN_WEEK || week > STATS_MAX_WEEK) return [];
  const [offense, defense] = await Promise.all([
    fetchFileRows(deps, offenseUrl(week, season), season, 'offense'),
    fetchFileRows(deps, defenseUrl(week, season), season, 'defense').catch(() => null),
  ]);
  return combineWeekRows(offense, defense, () => sleeperRows(deps, week, season));
}

/** Weeks worth loading for a season: up to the current week now, every week for past seasons. */
export function weeksToLoad(state: any, season: number): number[] {
  const current = Number(state?.season);
  let last = STATS_MAX_WEEK;
  if (current && season === current) {
    const type = String(state?.season_type ?? '').toLowerCase();
    if (type === 'pre') last = 0;
    else if (type === 'regular') last = Math.min(STATS_MAX_WEEK, Number(state?.week) || 0);
  }
  return Array.from({ length: Math.max(0, last - STATS_MIN_WEEK + 1) }, (_, i) => STATS_MIN_WEEK + i);
}

/**
 * Remembers that the server just failed or timed out, so the next requests (a season is ~18
 * weeks) go straight to the in-app build for a while instead of each waiting on the timeout.
 */
export function createServerGate(skipForMs = 60_000, now: () => number = () => Date.now()) {
  let downUntil = 0;
  return {
    shouldTry: (asleep = false) => !asleep && now() >= downUntil,
    markDown: () => {
      downUntil = now() + skipForMs;
    },
    markUp: () => {
      downUntil = 0;
    },
  };
}
