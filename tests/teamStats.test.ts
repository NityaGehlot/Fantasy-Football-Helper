import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ordinal, rankTeams, rankTier, teamProfile, rankProfile, usageRows, teamLeaders, fantasySplit, depthGroups, gameLog, shortName,
} from "../app/services/teamStats";

test("ordinal suffixes", () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 32].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "32nd"]);
});

test("ranks: ties share a rank, lower-is-better flips, missing values are unranked", () => {
  assert.deepEqual(rankTeams({ A: 10, B: 30, C: 30, D: null }, true), { A: 3, B: 1, C: 1 });
  assert.deepEqual(rankTeams({ A: 10, B: 30, C: 20 }, false), { A: 1, B: 3, C: 2 });
  assert.equal(rankTier(1), "top"); assert.equal(rankTier(8), "top"); assert.equal(rankTier(9), "mid"); assert.equal(rankTier(25), "low");
});

const chiTeam = { gp: 15, off_yd: 5554, pass_yd: 3803, rush_yd: 2013, down_3_att: 206, down_3_conv: 90, down_3_pct: 656.59, rz_att: 54, rz_conv: 33, rz_pct: 940.24, fum_lost: 11, pass_int: 11, pass_sack: 36, opp_off_yd: 5045, fga: 29, fgm: 23, kr_ypa: 24.33, pr_ypa: 9.18, penalty_yd: 816 };
const chiDef = { gp: 15, sack: 42, int: 15, fum_rec: 4, yds_allow: 5045, def_td: 1 };
const chiStanding = { wins: 12, losses: 3, ties: 0, pointsFor: 480, pointsAgainst: 315 };

test("team profile recomputes rates instead of trusting Sleeper's summed percentages", () => {
  const p = teamProfile(chiTeam, chiDef, chiStanding);
  const get = (k: string) => p.find(m => m.key === k)!;
  assert.equal(get("third_down").value, 90 / 206);
  assert.equal(get("red_zone").value, 33 / 54);
  assert.equal(get("points_for").value, 32);
  assert.equal(get("points_against").value, 21);
  assert.equal(get("total_yards").value, 5554 / 15);
  assert.equal(get("takeaways").value, 19);
  assert.equal(get("giveaways").value, 22);
  assert.equal(get("fg_pct").value, 23 / 29);
  assert.equal(get("third_down").display, "43.7%");
  assert.equal(get("points_for").group, "offense");
  assert.equal(get("points_against").higherIsBetter, false);
});

test("rankProfile ranks one team's metrics against all 32", () => {
  const all = {
    CHI: teamProfile(chiTeam, chiDef, chiStanding),
    GB: teamProfile({ ...chiTeam, off_yd: 6000 }, { ...chiDef, sack: 50 }, { ...chiStanding, pointsAgainst: 400 }),
  };
  const r = rankProfile(all, "CHI");
  assert.equal(r.find(m => m.key === "total_yards")!.rank, 2);
  assert.equal(r.find(m => m.key === "sacks")!.rank, 2);
  assert.equal(r.find(m => m.key === "points_against")!.rank, 1);
});

const players = [
  { player_id: "1", player: { first_name: "Caleb", last_name: "Williams", position: "QB" }, team: "CHI", stats: { gp: 15, off_snp: 900, tm_off_snp: 950, pass_yd: 3800, pass_td: 21, rush_att: 60, rush_yd: 300, pts_ppr: 280 } },
  { player_id: "2", player: { first_name: "D'Andre", last_name: "Swift", position: "RB" }, team: "CHI", stats: { gp: 15, off_snp: 600, tm_off_snp: 950, rush_att: 240, rush_yd: 1100, rec_tgt: 50, rec: 40, rec_yd: 300, pts_ppr: 220 } },
  { player_id: "3", player: { first_name: "Rome", last_name: "Odunze", position: "WR" }, team: "CHI", stats: { gp: 14, off_snp: 800, tm_off_snp: 900, rec_tgt: 120, rec: 80, rec_yd: 1100, pts_ppr: 230 } },
  { player_id: "4", player: { first_name: "No", last_name: "Snaps", position: "TE" }, team: "CHI", stats: {} },
  { player_id: "5", player: { first_name: "Other", last_name: "Guy", position: "WR" }, team: "GB", stats: { gp: 15, rec_tgt: 100, pts_ppr: 200 } },
];
const teamTotals = { rec_tgt: 465, rush_att: 478 };

test("usage rows: this team's players who played, with snap, target and carry share", () => {
  const rows = usageRows(players, "CHI", teamTotals);
  assert.deepEqual(rows.map(r => r.id), ["1", "3", "2"]); // by fantasy points
  const swift = rows.find(r => r.id === "2")!;
  assert.equal(swift.name, "D'Andre Swift");
  assert.equal(swift.snapShare, 600 / 950);
  assert.equal(swift.carryShare, 240 / 478);
  assert.equal(swift.targetShare, 50 / 465);
  assert.equal(rows.find(r => r.id === "1")!.targetShare, null); // no targets: blank, not 0%
});

test("leaders and fantasy split", () => {
  const rows = usageRows(players, "CHI", teamTotals);
  const l = teamLeaders(rows);
  assert.equal(l.find(x => x.key === "rush_yd")!.name, "D'Andre Swift");
  assert.equal(l.find(x => x.key === "rec_yd")!.name, "Rome Odunze");
  assert.equal(l.find(x => x.key === "pass_yd")!.value, 3800);
  const s = fantasySplit(rows);
  assert.deepEqual(s.map(x => x.position), ["QB", "WR", "RB"]);
  assert.equal(s[0].points, 280);
  assert.equal(Math.round(s.reduce((a, x) => a + x.share, 0) * 1000), 1000);
});

test("depth chart groups slots in football order with names", () => {
  const depth = { QB: ["1", "9"], RB: ["2"], WR1: ["3"], LDE: ["7"], K: ["8"], OL: ["a", "b", "c", "d", "e", "f"] };
  const ply = { "1": { full_name: "Caleb Williams" }, "2": { full_name: "D'Andre Swift" }, "3": { full_name: "Rome Odunze" }, "7": { full_name: "Montez Sweat" }, "8": { full_name: "Cairo Santos" } };
  const g = depthGroups(depth, ply);
  assert.deepEqual(g.map(x => x.title), ["Offense", "Defense", "Special teams"]);
  assert.deepEqual(g[0].slots[0], { slot: "QB", players: [{ id: "1", name: "Caleb Williams" }, { id: "9", name: "9" }] });
  assert.equal(g[0].slots.find(s => s.slot === "OL")!.players.length, 5);
  assert.equal(g[1].slots[0].slot, "LDE");
});

test("game log joins ESPN scores with the defense's weekly fantasy line", () => {
  const events = [
    { week: { number: 1 }, competitions: [{ status: { type: { completed: true } }, competitors: [
      { homeAway: "home", team: { abbreviation: "CAR" }, score: { value: 37 } },
      { homeAway: "away", team: { abbreviation: "CHI" }, score: { value: 59 } }] }] },
    { week: { number: 17 }, competitions: [{ status: { type: { completed: false } }, competitors: [
      { homeAway: "home", team: { abbreviation: "CHI" } },
      { homeAway: "away", team: { abbreviation: "WSH" } }] }] },
  ];
  const def = { "1": { stats: { pts_ppr: 6, pts_allow: 37, sack: 2, int: 1 } }, "10": null };
  const log = gameLog(events, def, "CHI");
  assert.deepEqual(log[0], { week: 1, opponent: "CAR", home: false, us: 59, them: 37, result: "W", defPoints: 6, sacks: 2, takeaways: 1 });
  assert.deepEqual(log[1], { week: 17, opponent: "WAS", home: true, us: null, them: null, result: null, defPoints: null, sacks: null, takeaways: null });
});

import { sumWeeks } from "../app/services/teamStats";

test("sumWeeks adds a team's weekly rows, crediting each game to the team the player played for", () => {
  const wk = (w: number, rows: any[]) => rows.map(r => ({ week: w, ...r }));
  const weeks = [
    wk(15, [
      { player_id: "TEAM_CHI", team: "CHI", stats: { rec_tgt: 30, rush_att: 25 } },
      { player_id: "3", team: "CHI", player: { first_name: "Rome", last_name: "Odunze", position: "WR" }, stats: { gp: 1, rec_tgt: 9, pts_ppr: 14 } },
      { player_id: "7", team: "NO", player: { first_name: "Traded", last_name: "Guy", position: "WR" }, stats: { gp: 1, rec_tgt: 6, pts_ppr: 9 } },
    ]),
    wk(16, [
      { player_id: "TEAM_CHI", team: "CHI", stats: { rec_tgt: 34, rush_att: 20 } },
      { player_id: "3", team: "CHI", player: { first_name: "Rome", last_name: "Odunze", position: "WR" }, stats: { gp: 1, rec_tgt: 11, pts_ppr: 20.5 } },
      { player_id: "7", team: "CHI", player: { first_name: "Traded", last_name: "Guy", position: "WR" }, stats: { gp: 1, rec_tgt: 4, pts_ppr: 5 } },
    ]),
  ];
  const { players, teamTotals } = sumWeeks(weeks, "CHI");
  assert.deepEqual(teamTotals, { rec_tgt: 64, rush_att: 45 });
  const rome = players.find(p => p.player_id === "3")!;
  assert.deepEqual(rome.stats, { gp: 2, rec_tgt: 20, pts_ppr: 34.5 });
  assert.deepEqual(players.find(p => p.player_id === "7")!.stats, { gp: 1, rec_tgt: 4, pts_ppr: 5 });
  assert.equal(rome.team, "CHI");
});

test("game log: a played week with no sacks or takeaways shows 0, not blank", () => {
  const events = [{ week: { number: 2 }, competitions: [{ status: { type: { completed: true } }, competitors: [
    { homeAway: "home", team: { abbreviation: "CHI" }, score: { value: 3 } },
    { homeAway: "away", team: { abbreviation: "MIN" }, score: { value: 9 } }] }] }];
  const log = gameLog(events, { "2": { stats: { pts_ppr: 7 } } }, "CHI");
  assert.equal(log[0].sacks, 0);
  assert.equal(log[0].takeaways, 0);
  assert.equal(log[0].result, "L");
});

test('shortName keeps the last name and suffix, shortens the first name', () => {
  assert.equal(shortName('Luther Burden III'), 'L. Burden III');
  assert.equal(shortName('Caleb Williams'), 'C. Williams');
  assert.equal(shortName('Tyson'), 'Tyson');
});
