import { test } from "node:test";
import assert from "node:assert/strict";
import { loadFantasyWeek, loadFantasyCore, loadWeekStats } from "../app/services/fantasyWeek";

const ok = <T,>(v: T) => async () => v;
const fail = async () => {
  throw new Error("Failed to fetch week 16 stats");
};
const deps = {
  getLeague: ok({ league_id: "L" }),
  getLeagueUsers: ok([{ user_id: "u1" }]),
  getRosters: ok([{ roster_id: 1, owner_id: "u1", players: ["p1"] }]),
  getPlayers: ok({ p1: { full_name: "Josh Allen" } }),
  getMatchups: ok([{ roster_id: 1 }]),
  getPlayerStatsByWeek: ok([{ player_id: "p1" }]),
};

test("the league, teams and roster still load when the stats server can't be reached", async () => {
  const out = await loadFantasyWeek("L", 16, 2026, { ...deps, getPlayerStatsByWeek: fail });
  assert.deepEqual(out.users, [{ user_id: "u1" }]);
  assert.equal(out.rosters.length, 1);
  assert.deepEqual(out.stats, []);
  assert.equal(out.statsError, true);
});

test("everything loads normally when the stats server answers", async () => {
  const out = await loadFantasyWeek("L", 16, 2026, deps);
  assert.deepEqual(out.stats, [{ player_id: "p1" }]);
  assert.equal(out.statsError, false);
});

test("missing matchups don't blank the roster either", async () => {
  const out = await loadFantasyWeek("L", 16, 2026, { ...deps, getMatchups: fail });
  assert.deepEqual(out.matchups, []);
  assert.equal(out.rosters.length, 1);
});

test("a Sleeper league failure still throws, so the screen can say so", async () => {
  await assert.rejects(loadFantasyWeek("L", 16, 2026, { ...deps, getRosters: fail }));
});

test("the league shows without waiting for a slow stats server", async () => {
  const never = () => new Promise<any[]>(() => {}); // a sleeping backend
  const core = await Promise.race([
    loadFantasyCore("L", 16, { ...deps, getPlayerStatsByWeek: never }),
    new Promise(r => setTimeout(() => r("timed out"), 200)),
  ]);
  assert.notEqual(core, "timed out");
  assert.equal((core as any).rosters.length, 1);
  assert.equal("stats" in (core as any), false);
});

test("week stats load on their own", async () => {
  assert.deepEqual(await loadWeekStats(16, 2026, deps), { stats: [{ player_id: "p1" }], statsError: false });
  assert.deepEqual(await loadWeekStats(16, 2026, { ...deps, getPlayerStatsByWeek: fail }), { stats: [], statsError: true });
});

test("week stats never leave the page waiting: odd answers and silent servers end the wait", async () => {
  const odd = async () => ({ error: "asleep" }) as any;
  assert.deepEqual(await loadWeekStats(16, 2026, { ...deps, getPlayerStatsByWeek: odd }), { stats: [], statsError: true });
  const never = () => new Promise<any[]>(() => {});
  assert.deepEqual(await loadWeekStats(16, 2026, { ...deps, getPlayerStatsByWeek: never }, 50), { stats: [], statsError: true });
});
