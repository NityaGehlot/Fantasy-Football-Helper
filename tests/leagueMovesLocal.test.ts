import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchLeagueMoves } from "../app/services/leagueMoves";

const deps = (calls: string[]) => ({
  getNFLState: async () => ({ week: 16 }),
  getLeagueUsers: async () => [{ user_id: "u1", display_name: "nitbitis2" }, { user_id: "u2", display_name: "Tirth123", metadata: { team_name: "Tirth FC" } }],
  getRosters: async () => [{ roster_id: 1, owner_id: "u1" }, { roster_id: 2, owner_id: "u2" }],
  getPlayers: async () => ({ p1: { full_name: "Adonai Mitchell", position: "WR", team: "NYJ" } }),
  getTransactions: async (_l: string, week: number) => {
    calls.push(`tx:${week}`);
    return week === 16
      ? [{ transaction_id: "t1", type: "free_agent", status: "complete", status_updated: 1700000000000, leg: 16, roster_ids: [2], adds: { p1: 2 }, drops: null, draft_picks: [], waiver_budget: [] }]
      : [];
  },
});

test("league activity is built in the browser from Sleeper's public data (no backend needed)", async () => {
  const calls: string[] = [];
  const moves = await fetchLeagueMoves("L1", 1, deps(calls));
  assert.deepEqual(calls.sort(), ["tx:15", "tx:16"]);
  assert.equal(moves.length, 1);
  assert.equal(moves[0].type, "free_agent");
  assert.equal(moves[0].sides[0].teamName, "Tirth FC");
  assert.equal(moves[0].sides[0].adds[0].name, "Adonai Mitchell");
  assert.equal(moves[0].involvesYou, false);
});

test("a failed week doesn't blank the whole list", async () => {
  const calls: string[] = [];
  const d = deps(calls);
  const orig = d.getTransactions;
  d.getTransactions = async (l: string, w: number) => { if (w === 15) throw new Error("boom"); return orig(l, w); };
  assert.equal((await fetchLeagueMoves("L1", 1, d)).length, 1);
});
