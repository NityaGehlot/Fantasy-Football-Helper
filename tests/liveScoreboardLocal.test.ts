import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLiveScoreboardLocal } from "../app/services/liveScoreboardLocal";

// A week-16 matchup in progress: Derrick Henry is playing (0.50 pts, 5 rush yards so far).
const espnEvent = (home: string, away: string, state: string, detail: string) => ({
  date: "2026-12-27T18:00Z",
  competitions: [{
    status: { period: 2, displayClock: "4:12", type: { state, shortDetail: detail } },
    competitors: [
      { homeAway: "home", score: "7", team: { abbreviation: home } },
      { homeAway: "away", score: "3", team: { abbreviation: away } },
    ],
  }],
});

const deps = {
  getLeague: async () => ({ season: "2026", roster_positions: ["RB", "WR", "BN"], scoring_settings: { rec: 1, rush_yd: 0.1 } }),
  getLeagueUsers: async () => [{ user_id: "u1", display_name: "nitbitis2" }, { user_id: "u2", display_name: "rival" }],
  getRosters: async () => [{ roster_id: 1, owner_id: "u1" }, { roster_id: 2, owner_id: "u2" }],
  getMatchups: async () => [
    { roster_id: 1, matchup_id: 5, starters: ["henry", "jw"], players: ["henry", "jw"], players_points: { henry: 0.5, jw: 0 } },
    { roster_id: 2, matchup_id: 5, starters: ["x"], players: ["x"], players_points: { x: 2 } },
  ],
  getPlayers: async () => ({
    henry: { full_name: "Derrick Henry", position: "RB", team: "BAL" },
    jw: { full_name: "Jameson Williams", position: "WR", team: "DET" },
    x: { full_name: "Other Guy", position: "WR", team: "KC" },
  }),
  fetchJson: async (url: string) => {
    if (url.includes("site.api.espn.com")) return { events: [espnEvent("BAL", "CLE", "in", "Q2 4:12"), espnEvent("DET", "MIN", "pre", "Sun 4:25 PM")] };
    if (url.includes("/projections/")) return [{ player_id: "henry", stats: { pts_ppr: 16 } }, { player_id: "jw", stats: { pts_ppr: 11 } }];
    if (url.includes("/stats/")) return [{ player_id: "henry", stats: { rush_att: 3, rush_yd: 5, pts_ppr: 0.5 } }];
    throw new Error(`unexpected ${url}`);
  },
};

test("builds the live scoreboard in the browser from Sleeper and ESPN", async () => {
  const board = await buildLiveScoreboardLocal("L1", 1, 16, deps);
  assert.equal(board.week, 16);
  assert.equal(board.isLive, true);
  const henry = board.me.starters.find(p => p.id === "henry")!;
  assert.equal(henry.points, 0.5);
  assert.equal(henry.game.state, "in");
  assert.equal(henry.statLine, "3 CAR, 5 YD"); // his live line, not "No stats recorded"
  const jw = board.me.starters.find(p => p.id === "jw")!;
  assert.equal(jw.game.state, "pre");
  assert.equal(board.opponent?.teamName, "rival");
  // both sides' odds add up to 100%
  assert.ok(Math.abs(board.me.winProbability + board.opponent!.winProbability - 1) < 1e-9);
});

test("no matchup for the roster is a clear error", async () => {
  await assert.rejects(buildLiveScoreboardLocal("L1", 9, 16, deps), /No week 16 matchup/);
});
