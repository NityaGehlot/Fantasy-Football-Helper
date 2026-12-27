import { test } from "node:test";
import assert from "node:assert/strict";
import { detectIntent, usesAdvisor, refineIntent } from "../../app/backend/services/intent";
import { buildDraftBoard, startersPerTeam } from "../../app/backend/services/draft";
import { findMentionedPlayers } from "../../app/backend/services/advisor";
import { buildDropForTargetPrompt, buildTradeEvaluationPrompt, buildGeneralPrompt } from "../../app/backend/services/advisorPrompts";
import { evaluateTrade } from "../../app/backend/services/tradeEngine";
import { rankDropCandidates } from "../../app/backend/services/waiver";
import type { PlayerValue } from "../../app/backend/services/playerValues";
import { p, team } from "./fixtures";

test("intent detection covers the main question types", () => {
  assert.equal(detectIntent("Who should I start this week?"), "start_sit");
  assert.equal(detectIntent("Josh Allen or Jalen Hurts?"), "start_sit");
  assert.equal(detectIntent("Who should I drop to pick up Rico Dowdle?"), "waiver");
  assert.equal(detectIntent("Any good waiver pickups?"), "waiver");
  assert.equal(detectIntent("Who should I trade for?"), "trade");
  assert.equal(detectIntent("Should I trade Bijan for Chase?"), "trade");
  assert.equal(detectIntent("Who should I draft first overall?"), "draft");
  assert.equal(detectIntent("How does PPR scoring work?"), "general");
});

const pv = (name: string, position: string, value: number): PlayerValue => ({
  key: `${position}|${name.toLowerCase()}`, name, position, team: "KC", gamesPlayed: 8,
  seasonAvg: value, last3Avg: value, priorSeasonAvg: null, injuryStatus: "ACTIVE", value,
});

test("draft board uses value over replacement and respects exclusions and needs", () => {
  const players = [
    pv("QB1", "QB", 24), pv("QB2", "QB", 22), pv("QB3", "QB", 21),
    pv("RB1", "RB", 20), pv("RB2", "RB", 14), pv("RB3", "RB", 9), pv("RB4", "RB", 6),
  ];
  const board = buildDraftBoard(players, { teams: 2, slots: ["QB", "RB", "RB"], excludeKeys: new Set(["RB|rb1"]), myPositionCounts: { QB: 1 } });
  // Replacement QB = QB2 (2 teams x 1 QB), replacement RB = RB4 (2 teams x 2 RB, RB1 drafted)
  assert.equal(board[0].name, "RB2");
  assert.equal(board[0].vor, 8);
  assert.ok(!board.some(b => b.name === "RB1"));
  assert.equal(board.find(b => b.name === "QB1")!.fillsNeed, false);
  assert.equal(board.find(b => b.name === "RB2")!.fillsNeed, true);
  assert.equal(startersPerTeam(["FLEX"]).RB, 0.45);
});

test("mentioned players are found by full name, and by unique last name on my roster", () => {
  const mine = [p("1", "WR", 10, { name: "Garrett Wilson" }), p("2", "RB", 10, { name: "Kenneth Walker III" })];
  const others = [p("3", "WR", 12, { name: "Ja'Marr Chase" }), p("4", "RB", 3, { name: "Rico Dowdle" })];
  const found = findMentionedPlayers("Should I trade Wilson for Ja'Marr Chase?", [...mine, ...others], mine);
  assert.deepEqual(found.map(f => f.id), ["1", "3"]);
  const waiver = findMentionedPlayers("drop kenneth walker to pick up rico dowdle", [...mine, ...others], mine);
  assert.deepEqual(waiver.map(f => f.id), ["2", "4"]);
});

test("prompts carry the pre-computed verdicts", () => {
  const roster = [p("a", "WR", 5, { name: "Bench Guy" }), p("b", "WR", 15, { name: "Star Guy" })];
  const target = p("t", "WR", 10, { name: "Hot Pickup" });
  const prompt = buildDropForTargetPrompt("who do I drop?", target, rankDropCandidates(roster, target, ["WR"]), roster);
  assert.match(prompt, /ADD Hot Pickup, DROP Bench Guy/);

  const me = team(1, "Me", roster);
  const them = team(2, "Them", [target]);
  const evalPrompt = buildTradeEvaluationPrompt("good trade?", evaluateTrade(me, them, [roster[1]], [target], ["WR"]));
  assert.match(evalPrompt, /DECLINE/);
});

test("draft board doesn't flag needs when the roster is unknown", () => {
  const board = buildDraftBoard([pv("QB1", "QB", 24), pv("QB2", "QB", 20)], { teams: 1, slots: ["QB"] });
  assert.ok(board.every(b => !b.fillsNeed));
});

test("sorting: 'or' alone, 'add' alone and long-term questions don't fall into the wrong path", () => {
  // "or" counts for start/sit only between two player names or with start/sit/play.
  assert.equal(detectIntent("Josh Allen or Jalen Hurts?"), "start_sit");
  assert.equal(detectIntent("Should I play Trevor Lawrence or Patrick Mahomes?"), "start_sit");
  assert.equal(detectIntent("Is it better to be aggressive or patient on waivers?"), "waiver");
  assert.equal(detectIntent("Is PPR or standard more fun?"), "general");
  // "going to play" is a news question, not a lineup decision.
  assert.equal(detectIntent("Is Trevor Lawrence going to play this week?"), "general");
  // "add" needs a player or position.
  assert.equal(detectIntent("Who can I add at TE?"), "waiver");
  assert.equal(detectIntent("Should I add Tank Bigsby?"), "waiver");
  assert.equal(detectIntent("What does this stat add up to?"), "general");
  // Long-term holds are general advice.
  assert.equal(detectIntent("Is Bijan Robinson or Jahmyr Gibbs the better long-term hold?"), "general");
  assert.equal(detectIntent("Who's the best dynasty asset on my team?"), "general");
  assert.equal(detectIntent("Should I trade Ja'Marr Chase or hold him?"), "trade");
  // A built trade: "send A for B".
  assert.equal(detectIntent("Should I send Kyren Williams and Jordan Addison to Chase & The Golden Boys for Breece Hall?"), "trade");
});

test("general questions go to the advisor even when they name players", () => {
  // "Is Bijan or Gibbs the better long-term hold?" must not get a this-week START verdict
  assert.equal(usesAdvisor("general", 2, null, true), true);
  assert.equal(usesAdvisor("general", 0, "RB", true), true);
  assert.equal(usesAdvisor("general", 0, null, false), true);
  // this week's start/sit about named players or one position keeps the detailed comparison
  assert.equal(usesAdvisor("start_sit", 2, null, true), false);
  assert.equal(usesAdvisor("start_sit", 0, "QB", true), false);
  assert.equal(usesAdvisor("start_sit", 0, null, true), true); // whole lineup
  assert.equal(usesAdvisor("waiver", 1, null, true), true);
  assert.equal(usesAdvisor("trade", 2, null, true), true);
});

test("a general question about named players carries their real data", () => {
  const bijan = p("b", "RB", 18.4, { name: "Bijan Robinson", team: "ATL" });
  const gibbs = p("g", "RB", 21.1, { name: "Jahmyr Gibbs", team: "DET" });
  const prompt = buildGeneralPrompt("Is Bijan Robinson or Jahmyr Gibbs the better long-term hold?", [], [bijan, gibbs]);
  assert.match(prompt, /PLAYERS IN THE QUESTION \(real data/);
  assert.match(prompt, /Bijan Robinson \(RB, ATL\) — 18\.40 pts\/g/);
  assert.match(prompt, /Jahmyr Gibbs \(RB, DET\) — 21\.10 pts\/g/);
  // no named players: no empty section
  assert.doesNotMatch(buildGeneralPrompt("how do byes work?", []), /PLAYERS IN THE QUESTION \(real data/);
});

test("named players with no team set keep the stats-backed flow (the advisor has no data for them)", () => {
  assert.equal(usesAdvisor("general", 1, null, false), false);
  assert.equal(usesAdvisor("general", 2, null, false), false);
});

test("hold and keeper don't override start/sit or drop questions", () => {
  assert.equal(detectIntent("Should I start Kyren Williams or hold him on the bench?"), "start_sit");
  assert.equal(detectIntent("Can I hold Tee Higgins in my flex"), "start_sit");
  assert.equal(detectIntent("Drop Tank Bigsby or hold him?"), "waiver");
  assert.equal(detectIntent("Who should I start in my keeper league?"), "start_sit");
  // long-term questions stay general
  assert.equal(detectIntent("Is Bijan Robinson or Jahmyr Gibbs the better long-term hold?"), "general");
  assert.equal(detectIntent("Who's the better dynasty asset, Puka or Nabers?"), "general");
  assert.equal(detectIntent("Should I hold or sell Kyle Pitts?"), "general");
});

test("two players found in an 'or' question count as start/sit, even in lowercase", () => {
  assert.equal(refineIntent("general", "josh allen or jalen hurts?", 2), "start_sit");
  assert.equal(refineIntent("general", "Mahomes or Allen?", 2), "start_sit");
  // long-term phrasing and one-player questions are left alone
  assert.equal(refineIntent("general", "Is Bijan or Gibbs the better long-term hold?", 2), "general");
  assert.equal(refineIntent("general", "Is Trevor Lawrence going to play?", 1), "general");
  assert.equal(refineIntent("waiver", "drop allen or hurts?", 2), "waiver");
});
