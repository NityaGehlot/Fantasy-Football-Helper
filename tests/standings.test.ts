import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStandings, gamesBack } from "../app/services/standings";

const roster = (id: number, owner: string, w: number, l: number, fpts: number, ppts: number, extra: any = {}) => ({
  roster_id: id, owner_id: owner,
  settings: { wins: w, losses: l, ties: 0, fpts, fpts_decimal: 50, fpts_against: 1000, fpts_against_decimal: 0, ppts, ppts_decimal: 0 },
  metadata: extra,
});
const users = [
  { user_id: "a", display_name: "alpha", metadata: { team_name: "Alpha Dogs" }, avatar: "abc" },
  { user_id: "b", display_name: "bravo", metadata: {} },
  { user_id: "c", display_name: "charlie", metadata: {} },
];

test("standings sort by record, then points; playoff line and names", () => {
  const rows = buildStandings([roster(1, "a", 8, 7, 1500, 1800), roster(2, "b", 10, 5, 1400, 1600), roster(3, "c", 8, 7, 1600, 1900, { streak: "3W", record: "LLWWLWWW" })], users, 2);
  assert.deepEqual(rows.map(r => r.name), ["bravo", "charlie", "Alpha Dogs"]);
  assert.deepEqual(rows.map(r => r.rank), [1, 2, 3]);
  assert.deepEqual(rows.map(r => r.inPlayoffs), [true, true, false]);
  assert.equal(rows[0].pf, 1400.5);
  assert.equal(rows[1].streak, "3W");
  assert.equal(rows[1].recent, "WLWWW");
  assert.equal(rows[2].avatar, "https://sleepercdn.com/avatars/thumbs/abc");
  assert.equal(rows[2].efficiency, 83.4);
});

test("power rank rewards scoring as well as wins", () => {
  const rows = buildStandings([roster(1, "a", 9, 6, 1200, 1500), roster(2, "b", 8, 7, 1700, 1800)], users);
  const a = rows.find(r => r.ownerId === "a")!, b = rows.find(r => r.ownerId === "b")!;
  assert.equal(a.rank, 1);
  assert.equal(b.powerRank, 1);
});

test("games back from the last playoff spot", () => {
  const rows = buildStandings([roster(1, "a", 10, 5, 1, 1), roster(2, "b", 9, 6, 1, 1), roster(3, "c", 7, 8, 1, 1)], users, 2);
  assert.equal(gamesBack(rows[2], rows, 2), 2);
  assert.equal(gamesBack(rows[0], rows, 2), 0);
});

test("no games yet: efficiency is null", () => {
  const [r] = buildStandings([roster(1, "a", 0, 0, 0, 0)], users);
  assert.equal(r.efficiency, null);
});
