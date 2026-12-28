import { test } from "node:test";
import assert from "node:assert/strict";
import { combineWeekRows, weekRowsTtl, weekHasStartedFor } from "../app/backend/services/statsRows";
import { buildWeekRowsLocally, createServerGate, fetchWithTimeout, weeksToLoad } from "../app/services/weekStats";
import { createTtlCache } from "../app/backend/utils/ttlCache";
import { createCache } from "../app/services/cache";

const json = (body: any, status = 200) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as any as Response;

const sleeperLine = (id: string, team: string, position: string, stats: any) => ({
  player_id: id,
  team,
  opponent: "XXX",
  player: { first_name: "A", last_name: id, position, team },
  stats: { gp: 1, ...stats },
});

test("a week file with a late game missing takes that game's players and defense from Sleeper", async () => {
  const offense = [
    { player_id: "00-1", team: "JAX", position: "QB", game_played: false, fantasy_points_ppr: 0 },
    { player_id: "00-2", team: "BUF", position: "QB", game_played: true, fantasy_points_ppr: 20 },
  ];
  const defense = [
    { player_id: "DEF_JAX", team: "JAX", position: "DEF", fantasy_points_ppr: 0 },
    { player_id: "DEF_BUF", team: "BUF", position: "DEF", fantasy_points_ppr: 7 },
  ];
  let calls = 0;
  const rows = await combineWeekRows(offense, defense, async () => {
    calls++;
    return [
      { player_id: "00-1", team: "JAX", position: "QB", fantasy_points_ppr: 18.5, source: "sleeper" },
      { player_id: "DEF_JAX", team: "JAX", position: "DEF", fantasy_points_ppr: 9, source: "sleeper" },
      { player_id: "DEF_BUF", team: "BUF", position: "DEF", fantasy_points_ppr: 99, source: "sleeper" },
    ];
  });
  assert.equal(calls, 1);
  const by = Object.fromEntries(rows.map(r => [r.player_id, r]));
  assert.equal(by["00-1"].fantasy_points_ppr, 18.5);
  assert.equal(by["00-2"].fantasy_points_ppr, 20);
  assert.equal(by.DEF_JAX.fantasy_points_ppr, 9, "JAX defense comes from Sleeper");
  assert.equal(by.DEF_BUF.fantasy_points_ppr, 7, "BUF's finished game keeps the file's row");
});

test("a complete week file doesn't call Sleeper and caches long; live weeks cache 2 minutes", async () => {
  const offense = [{ player_id: "00-2", team: "BUF", game_played: true, fantasy_points_ppr: 20 }];
  const rows = await combineWeekRows(offense, [], async () => {
    throw new Error("should not be called");
  });
  assert.equal(rows.length, 1);
  assert.equal(weekRowsTtl(rows, 1), 30);
  assert.equal(weekRowsTtl([{ source: "sleeper" }], 1), 2);
  assert.equal(weekRowsTtl([], 1), 2);
});

test("weekHasStartedFor and weeksToLoad follow Sleeper's NFL state", () => {
  const state = { season: "2026", season_type: "regular", week: 16 };
  assert.equal(weekHasStartedFor(state, 16, 2026), true);
  assert.equal(weekHasStartedFor(state, 17, 2026), false);
  assert.equal(weekHasStartedFor(state, 18, 2025), true);
  assert.deepEqual(weeksToLoad(state, 2026), Array.from({ length: 16 }, (_, i) => i + 1));
  assert.equal(weeksToLoad(state, 2025).length, 22);
  assert.deepEqual(weeksToLoad({ season: "2026", season_type: "pre" }, 2026), []);
});

test("the app builds a live week from Sleeper when nfl-data has no file yet", async () => {
  const urls: string[] = [];
  const fetchFn = (async (url: string) => {
    urls.push(url);
    if (url.includes("raw.githubusercontent.com")) return json({}, 404);
    if (url.startsWith("https://api.sleeper.app/stats/nfl/2026/16")) {
      return json([
        sleeperLine("4046", "KC", "QB", { pts_ppr: 21.3, pass_yd: 250, pass_td: 2 }),
        sleeperLine("KC", "KC", "DEF", { pts_ppr: 6, pts_allow: 17, sack: 3 }),
        sleeperLine("999", "KC", "WR", { gp: 0 }), // on the roster, didn't play
      ]);
    }
    throw new Error(`unexpected ${url}`);
  }) as any;
  const rows = await buildWeekRowsLocally(16, 2026, {
    fetchFn,
    getState: async () => ({ season: "2026", season_type: "regular", week: 16 }),
    getPlayers: async () => ({ "4046": { gsis_id: "00-0033873" } }),
  });
  assert.equal(rows.length, 2);
  const qb = rows.find(r => r.position === "QB");
  assert.equal(qb.player_id, "00-0033873", "keeps nfl-data's GSIS id");
  assert.equal(qb.passing_yards, 250);
  assert.equal(qb.source, "sleeper");
  const def = rows.find(r => r.position === "DEF");
  assert.equal(def.player_id, "DEF_KC");
  assert.equal(def.points_allowed, 17);
  assert.ok(urls.some(u => u.includes("2026%20Offense/player_stats_2026_week16.json")));
});

test("the app falls back to Sleeper's second host and never calls Sleeper for future weeks", async () => {
  const hosts: string[] = [];
  const fetchFn = (async (url: string) => {
    if (url.includes("raw.githubusercontent.com")) return json({}, 404);
    hosts.push(new URL(url).host);
    if (url.startsWith("https://api.sleeper.app")) return json({}, 503);
    return json([sleeperLine("1", "BUF", "RB", { pts_ppr: 12, rush_yd: 80 })]);
  }) as any;
  const deps = { fetchFn, getState: async () => ({ season: "2026", season_type: "regular", week: 16 }), getPlayers: async () => ({}) };
  const rows = await buildWeekRowsLocally(16, 2026, deps);
  assert.deepEqual(hosts, ["api.sleeper.app", "api.sleeper.com"]);
  assert.equal(rows[0].rushing_yards, 80);
  hosts.length = 0;
  assert.deepEqual(await buildWeekRowsLocally(17, 2026, deps), []);
  assert.deepEqual(hosts, []);
});

test("a slow server is given up on, and skipped for a while after", async () => {
  const never = (() => new Promise<Response>(() => undefined)) as any;
  const started = Date.now();
  await assert.rejects(fetchWithTimeout(never, "http://x/", 30), /Timed out/);
  assert.ok(Date.now() - started < 1000);

  let t = 0;
  const gate = createServerGate(60_000, () => t);
  assert.equal(gate.shouldTry(), true);
  assert.equal(gate.shouldTry(true), false, "known asleep");
  gate.markDown();
  assert.equal(gate.shouldTry(), false);
  t = 60_001;
  assert.equal(gate.shouldTry(), true);
  gate.markDown();
  gate.markUp();
  assert.equal(gate.shouldTry(), true);
});

test("both caches accept a TTL that depends on the loaded value", async () => {
  let t = 0;
  const server = createTtlCache(() => t);
  let loads = 0;
  const load = async () => (++loads, [{ source: "sleeper" }]);
  await server.get("k", rows => weekRowsTtl(rows, 1000), load);
  t = 1500;
  await server.get("k", rows => weekRowsTtl(rows, 1000), load);
  assert.equal(loads, 1);
  t = 2500;
  await server.get("k", rows => weekRowsTtl(rows, 1000), load);
  assert.equal(loads, 2);

  let now = 0;
  const app = createCache({ now: () => now });
  let appLoads = 0;
  await app.get("k", (v: number) => v, async () => (++appLoads, 100));
  now = 99;
  await app.get("k", (v: number) => v, async () => (++appLoads, 100));
  now = 101;
  await app.get("k", (v: number) => v, async () => (++appLoads, 100));
  assert.equal(appLoads, 2);
});
