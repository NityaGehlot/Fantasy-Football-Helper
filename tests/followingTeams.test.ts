import { test } from "node:test";
import assert from "node:assert/strict";
import { NFL_DIVISIONS, NFL_TEAM_INFO, rowsOf, teamColor, textOn } from "../app/services/following";
import { NFL_TEAMS } from "../app/services/playerStatus";

test("the eight divisions hold all 32 teams exactly once, four each", () => {
  assert.equal(NFL_DIVISIONS.length, 8);
  const all = NFL_DIVISIONS.flatMap(d => d.teams);
  assert.ok(NFL_DIVISIONS.every(d => d.teams.length === 4));
  assert.deepEqual([...all].sort(), [...NFL_TEAMS].sort());
  assert.deepEqual(NFL_DIVISIONS.find(d => d.name === "NFC North")!.teams, ["CHI", "DET", "GB", "MIN"]);
});

test("followed teams fill rows of the same width, padding the last row with empty slots", () => {
  assert.deepEqual(rowsOf(["A", "B", "C", "D", "E"], 4), [["A", "B", "C", "D"], ["E", null, null, null]]);
  assert.deepEqual(rowsOf([], 4), []);
});

test("names on a filled team color stay readable", () => {
  assert.equal(textOn(NFL_TEAM_INFO.PIT.color), "dark");
  assert.equal(textOn(NFL_TEAM_INFO.NO.color), "dark");
  assert.equal(textOn(NFL_TEAM_INFO.CHI.color), "light");
  assert.equal(textOn(NFL_TEAM_INFO.KC.color), "light");
});

test("teamColor: known teams use their color, free agents fall back", () => {
  assert.equal(teamColor("sea", "#000"), NFL_TEAM_INFO.SEA.color);
  assert.equal(teamColor("FA", "#123456"), "#123456");
  assert.equal(teamColor(undefined, "#123456"), "#123456");
});
