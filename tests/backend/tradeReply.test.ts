import { test } from "node:test";
import assert from "node:assert/strict";
import { tradeIdeasReply } from "../../app/backend/services/advisorPrompts";

const P = (id: string, name: string, position: string, value: number, injuryStatus?: string) => ({ id, name, position, value, injuryStatus }) as any;
const idea: any = {
  partner: { teamName: "tirth0157" },
  give: [P("1", "Caleb Williams", "QB", 18.97), P("2", "Bijan Robinson", "RB", 12.63, "Out")],
  get: [P("3", "Jaxon Smith-Njigba", "WR", 26.85)],
  myGain: 12.71, theirGain: 0.67, fairness: 0.85, reasons: [],
  myLineup: [{ in: P("4", "Spencer Rattler", "QB", 17.5), out: P("1", "Caleb Williams", "QB", 19) }],
  theirLineup: [],
};

test("trade replies read as short cards", () => {
  const text = tradeIdeasReply([idea]);
  assert.match(text, /^One trade that helps your lineup:/);
  assert.match(text, /\*\*Trade 1 with tirth0157\*\*/);
  assert.match(text, /• \*\*Give:\*\* Caleb Williams \(QB, 19\.0 pts\/g\), Bijan Robinson \(RB, 12\.6 pts\/g, out\)/);
  assert.match(text, /• Your lineup \+12\.7 pts\/week · theirs \+0\.7 · 85% fair/);
  assert.match(text, /• You start Spencer Rattler over Caleb Williams/);
  assert.match(text, /tirth0157 will need to drop a bench player/);
  assert.doesNotMatch(text, /avg opponent rank|overall \{/);
});
