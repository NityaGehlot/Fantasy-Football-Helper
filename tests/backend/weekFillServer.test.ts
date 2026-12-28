import { test } from "node:test";
import assert from "node:assert/strict";
import { teamsMissingGames, fillUnfinishedGames } from "../../app/backend/services/statsStore";

test("server fills rows of teams whose game isn't in the file yet", () => {
  const offense = [
    { player_id: "00-1", team: "JAX", game_played: false, fantasy_points_ppr: 0, practice_primary_injury: "Concussion" },
    { player_id: "00-2", team: "BUF", game_played: true, fantasy_points_ppr: 20 },
  ];
  const missing = teamsMissingGames(offense);
  assert.deepEqual([...missing], ["JAX"]);
  const sleeper = [
    { player_id: "00-1", team: "JAX", position: "QB", game_played: true, fantasy_points_ppr: 14.64, passing_yards: 141, practice_primary_injury: "", source: "sleeper" },
    { player_id: "00-2", team: "BUF", position: "QB", fantasy_points_ppr: 99 },
  ];
  const out = fillUnfinishedGames(offense, sleeper, missing);
  assert.equal(out[0].fantasy_points_ppr, 14.64);
  assert.equal(out[0].passing_yards, 141);
  assert.equal(out[0].practice_primary_injury, "Concussion");
  assert.equal(out[1].fantasy_points_ppr, 20);
});
