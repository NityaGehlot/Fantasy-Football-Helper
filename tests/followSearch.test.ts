import { test } from "node:test";
import assert from "node:assert/strict";
import { searchPlayersToFollow } from "../app/services/following";

const players: Record<string, any> = {
  "1": { player_id: "1", full_name: "Geno Smith", position: "QB", team: "NYJ", search_rank: 40 },
  "2": { player_id: "2", full_name: "DeVonta Smith", position: "WR", team: "PHI", search_rank: 20 },
  "3": { player_id: "3", full_name: "Smithy Jones", position: "RB", team: "ATL", search_rank: 300 },
  "4": { player_id: "4", full_name: "Lineman Smith", position: "OT", team: "DAL", search_rank: 5 },
  "5": { player_id: "5", full_name: "Retired Smith", position: "WR", team: null, search_rank: 1 },
  DET: { player_id: "DET", first_name: "Detroit", last_name: "Lions", position: "DEF", team: "DET" },
};

test("finds fantasy players by first or last name, best-known first", () => {
  assert.deepEqual(searchPlayersToFollow(players, "smith").map(p => p.id), ["2", "1", "3"]);
  assert.deepEqual(searchPlayersToFollow(players, "geno").map(p => p.id), ["1"]);
});

test("skips non-fantasy positions and players without a team; 2+ letters needed", () => {
  const ids = searchPlayersToFollow(players, "smith").map(p => p.id);
  assert.ok(!ids.includes("4") && !ids.includes("5"));
  assert.deepEqual(searchPlayersToFollow(players, "s"), []);
});

test("team defenses match by city, nickname or abbreviation", () => {
  assert.deepEqual(searchPlayersToFollow(players, "lions").map(p => p.id), ["DET"]);
  assert.deepEqual(searchPlayersToFollow(players, "det").map(p => [p.id, p.name, p.position]), [["DET", "Detroit Lions", "DEF"]]);
});

test("respects the limit", () => {
  assert.equal(searchPlayersToFollow(players, "smith", 2).length, 2);
});

import { groupFollowing, positionGroup, FOLLOW_POSITIONS } from "../app/services/following";
test("defensive players can be found and followed, grouped as DL / LB / DB", () => {
  const roster: Record<string, any> = {
    "10": { full_name: "Micah Parsons", position: "LB", team: "GB", search_rank: 400 },
    "11": { full_name: "Myles Garrett", position: "DE", team: "CLE", search_rank: 420 },
    "12": { full_name: "Kyle Hamilton", position: "S", team: "BAL", search_rank: 500 },
    "13": { full_name: "Joe Lineman", position: "OT", team: "BAL", search_rank: 900 },
  };
  assert.deepEqual(searchPlayersToFollow(roster, "micah").map(p => p.id), ["10"]);
  assert.deepEqual(searchPlayersToFollow(roster, "garrett").map(p => p.position), ["DE"]);
  assert.deepEqual(searchPlayersToFollow(roster, "hamilton").map(p => p.id), ["12"]);
  assert.deepEqual(searchPlayersToFollow(roster, "joe"), []); // offensive linemen stay out
  assert.equal(positionGroup("DE"), "DL");
  assert.equal(positionGroup("CB"), "DB");
  assert.equal(positionGroup("OLB"), "LB");
  assert.equal(positionGroup("WR"), "WR");
  assert.ok(["DL", "LB", "DB"].every(p => (FOLLOW_POSITIONS as readonly string[]).includes(p)));
  const groups = groupFollowing(["10", "11", "12"], roster, null, {}, "DB");
  assert.deepEqual(groups.flatMap(g => g.players.map(p => p.id)), ["12"]);
});
