import { test } from "node:test";
import assert from "node:assert/strict";
import { teamsMissingGames, sleeperStatsToRow, fillRowFromSleeper } from "../app/services/weekFill";

const row = (team: string, played: boolean, extra: any = {}) => ({ team, game_played: played, fantasy_points_ppr: played ? 5 : 0, ...extra });

test("teams whose rows all say game_played false are missing from the file", () => {
  const rows = [row("JAX", false), row("JAX", false), row("BUF", true), row("BUF", false), row("DAL", false)];
  assert.deepEqual([...teamsMissingGames(rows)].sort(), ["DAL", "JAX"]);
});

test("a fully filled week has no missing teams; DEF_ rows don't count", () => {
  const rows = [row("BUF", true), row("BUF", false), { player_id: "DEF_JAX", team: "JAX", game_played: false }];
  assert.equal(teamsMissingGames(rows).size, 0);
});

test("Sleeper stat line becomes an nfl-data row (Lawrence week 16)", () => {
  const s = { gp: 1, pts_ppr: 14.64, pass_cmp: 12, pass_att: 24, pass_yd: 141, pass_td: 2, pass_int: 1, rush_att: 4, rush_yd: 20 };
  const r = sleeperStatsToRow(s)!;
  assert.equal(r.fantasy_points_ppr, 14.64);
  assert.equal(r.completions, 12); assert.equal(r.attempts, 24); assert.equal(r.passing_yards, 141);
  assert.equal(r.passing_tds, 2); assert.equal(r.passing_interceptions, 1);
  assert.equal(r.carries, 4); assert.equal(r.rushing_yards, 20);
  assert.equal(r.game_played, true);
});

test("no game in the Sleeper line gives null", () => {
  assert.equal(sleeperStatsToRow({}), null);
  assert.equal(sleeperStatsToRow(null), null);
});

test("filling keeps the file's injury and practice fields", () => {
  const file = { player_id: "00-0036971", team: "JAX", opponent_team: "DAL", game_played: false, fantasy_points_ppr: 0, practice_status: "Full", practice_primary_injury: "Concussion" };
  const out = fillRowFromSleeper(file, { gp: 1, pts_ppr: 14.64, pass_yd: 141 });
  assert.equal(out.fantasy_points_ppr, 14.64);
  assert.equal(out.passing_yards, 141);
  assert.equal(out.practice_primary_injury, "Concussion");
  assert.equal(out.player_id, "00-0036971");
  assert.equal(out.source, "sleeper");
  // Nothing from Sleeper: the file row stays as it was.
  assert.deepEqual(fillRowFromSleeper(file, {}), file);
});
