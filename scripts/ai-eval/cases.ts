// scripts/ai-eval/cases.ts
// The fixed test questions, asked as roster 4 ("Team Red white and berry") of the saved league
// (snapshot/meta.json). Picks are filled in only where the app's own numbers decide the answer.

import type { EvalCase } from "../../app/backend/eval/grade";

export const CASES: EvalCase[] = [
  // Start / sit
  { id: "lineup", kind: "start_sit", question: "Who should I start this week?", expected: { mustMention: ["Trevor Lawrence"] } },
  { id: "two-player-injury", kind: "start_sit", question: "Should I start Kyren Williams or Zach Charbonnet this week?", expected: {} },
  { id: "position", kind: "start_sit", question: "Which QB should I start this week?", expected: { impossible: ["Mahomes at RB", "Lawrence at RB"] } },
  { id: "two-wr", kind: "start_sit", question: "Start Rome Odunze or Tank Dell?", expected: {} },
  // Waivers
  { id: "open-spot", kind: "waiver", question: "I have 1 open roster spot. Who should I pick up?", expected: {}, setup: { removePlayers: ["Devaughn Vele"] } },
  { id: "pickups", kind: "waiver", question: "Who are the best waiver pickups for my team?", expected: {} },
  { id: "drop-for-target", kind: "waiver", question: "Who should I drop to pick up Tank Bigsby?", expected: { mustMention: ["Tank Bigsby"] } },
  // Trades
  { id: "trade-ideas", kind: "trade", question: "Who should I trade for?", expected: {} },
  { id: "trade-for-player", kind: "trade", question: "Who should I trade to Chase & The Golden Boys to get Jaxon Smith-Njigba?", expected: { mustMention: ["Jaxon Smith-Njigba"] } },
  { id: "hand-built-trade", kind: "trade", question: "Should I send Kyren Williams and Jordan Addison to Chase & The Golden Boys for Breece Hall?", expected: { mustMention: ["Breece Hall"] } },
  { id: "one-for-one", kind: "trade", question: "Should I trade Ja'Marr Chase for Amon-Ra St. Brown?", expected: {} },
  // Draft
  { id: "draft", kind: "draft", question: "Who should I draft next?", expected: {} },
  // General
  { id: "playoffs", kind: "general", question: "How does my team look for the playoffs?", expected: {} },
  { id: "weakness", kind: "general", question: "What's the biggest weakness on my team right now?", expected: {} },
  { id: "injury-news", kind: "general", question: "Is Trevor Lawrence going to play this week?", expected: { mustMention: ["Trevor Lawrence"] } },
  // Sorting traps (today's regex sends any "or" to start/sit)
  { id: "trap-play-or", kind: "start_sit", question: "Should I play Trevor Lawrence or Patrick Mahomes?", expected: {} },
  { id: "trap-add-te", kind: "waiver", question: "Who can I add at TE?", expected: {} },
  { id: "trap-long-term", kind: "general", question: "Is Bijan Robinson or Jahmyr Gibbs the better long-term hold?", expected: {} },
];
