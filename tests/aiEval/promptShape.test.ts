import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildAdvisorInstructions,
  buildDraftPrompt,
  buildDropForTargetPrompt,
  buildGeneralPrompt,
  buildLineupPrompt,
  buildOpenSpotPrompt,
  buildPickupPrompt,
  buildTradeEvaluationPrompt,
  buildTradeIdeasPrompt,
} from "../../app/backend/services/advisorPrompts";
import {
  buildQBResponseFormat,
  buildRosterDecisionResponseFormat,
  buildSkillPositionResponseFormat,
} from "../../app/backend/services/promptBuilder";
import { evaluateTrade } from "../../app/backend/services/tradeEngine";
import { rankDropCandidates } from "../../app/backend/services/waiver";
import { p, team } from "../backend/fixtures";

const roster = [p("1", "QB", 20, { name: "Josh Allen" }), p("2", "WR", 12, { name: "Rome Odunze" }), p("3", "RB", 9, { name: "Kyren Williams" })];
const target = p("9", "WR", 14, { name: "Tank Dell" });
const me = team(1, "Mine", roster);
const them = team(2, "Theirs", [target, p("8", "RB", 6)]);
const idea = evaluateTrade(me, them, [roster[2]], [target], ["QB", "RB", "WR", "FLEX"]);
const draftEntry: any = { key: "WR|x", name: "Puka Nacua", position: "WR", team: "LAR", gamesPlayed: 10, seasonAvg: 20, last3Avg: 20, priorSeasonAvg: null, injuryStatus: "ACTIVE", value: 20, vor: 8, positionRank: 1, fillsNeed: true };

const advisorPrompts: Record<string, string> = {
  lineup: buildLineupPrompt("Who should I start?", [{ label: "QB", player: { id: "1", name: "Josh Allen", position: "QB", value: 20 }, changed: false, locked: false }], [], [], {}, []),
  pickup: buildPickupPrompt("pickups?", [], roster),
  drop: buildDropForTargetPrompt("who do I drop?", target, rankDropCandidates(roster, target, ["WR"]), roster),
  openSpot: buildOpenSpotPrompt("open spot", { open: 1, size: 16, used: 15, needs: [], pickups: [] }, roster),
  tradeIdeas: buildTradeIdeasPrompt("trade ideas?", [idea], roster),
  tradeEvaluation: buildTradeEvaluationPrompt("good trade?", idea),
  tradeProposal: buildTradeEvaluationPrompt("send it?", idea, { headline: "Send it.", edits: [] }),
  draft: buildDraftPrompt("who to draft?", [draftEntry], "2026", ["note"]),
  general: buildGeneralPrompt("how do byes work?", roster),
};

const analysisFormats: Record<string, string> = {
  qbOne: buildQBResponseFormat(["Josh Allen"]),
  qbTwo: buildQBResponseFormat(["Josh Allen", "Patrick Mahomes"]),
  skillOne: buildSkillPositionResponseFormat("WR", ["Rome Odunze"]),
  skillTwo: buildSkillPositionResponseFormat("RB", ["Kyren Williams", "Zach Charbonnet"]),
  rosterDecision: buildRosterDecisionResponseFormat("WR", ["A", "B", "C"], 2),
};

for (const [name, prompt] of Object.entries({ ...advisorPrompts, ...analysisFormats })) {
  test(`${name}: answer first, at most 3 reasons, a watch-out line, no section scaffolding`, () => {
    assert.match(prompt, /Line 1/);
    assert.match(prompt, /2-3 short "•" reasons \(at most 3\)/);
    assert.match(prompt, /Watch out: \.\.\./);
    assert.doesNotMatch(prompt, /──|▶ (WHY|RISK|HEAD TO HEAD|BREAKDOWN|TOP|PRIORITY|NEXT|STRATEGY|PICK|OPEN|BEST|HOW|SEND|OTHER|INJURIES|CLOSE|RANKING|START \(|BENCH \()/);
    assert.doesNotMatch(prompt, /Use "▶"/);
  });
}

test("two-player analysis still asks for the VERDICT line the AI record reads", () => {
  assert.match(analysisFormats.qbTwo, /▶ VERDICT: START \[NAME\] over \[NAME\]/);
  assert.match(analysisFormats.skillTwo, /▶ VERDICT: START \[NAME\] over \[NAME\]/);
});

test("the shared advisor rules are short", () => {
  assert.ok(buildAdvisorInstructions().length < 900, `${buildAdvisorInstructions().length} characters`);
  assert.match(buildAdvisorInstructions(), /never reverse it/);
  assert.match(buildAdvisorInstructions(), /Never invent stats, injuries or news/);
});
