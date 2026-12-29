import { test } from "node:test";
import assert from "node:assert/strict";
import { lineupChanges } from "../../app/backend/services/tradeEngine";
import { DEFAULT_SLOTS } from "../../app/backend/services/lineup";

const P = (id: string, position: string, value: number) => ({ id, name: id, position, value }) as any;

// tirth0157's side of the screenshot trade: gets Caleb (QB) and Bijan (RB), sends JSN (WR).
const core = [P("WR A", "WR", 20), P("WR B", "WR", 15), P("TE", "TE", 8), P("RB 2", "RB", 9), P("K", "K", 8), P("DEF", "DEF", 7)];
const before = [P("Quentin", "WR", 11.6), P("Hurts", "QB", 5.9), P("JSN", "WR", 26.9), P("Breece", "RB", 9.8), ...core];
const after = [P("Quentin", "WR", 11.6), P("Hurts", "QB", 5.9), P("Breece", "RB", 9.8), ...core, P("Caleb", "QB", 19), P("Bijan", "RB", 12.6)];

test("lineup changes only pair players who could swap spots", () => {
  const pairs = lineupChanges(before, after, DEFAULT_SLOTS).map(c => `${c.in?.name ?? "-"}>${c.out?.name ?? "-"}`);
  assert.ok(pairs.includes("Caleb>Hurts"), pairs.join(", "));
  for (const c of lineupChanges(before, after, DEFAULT_SLOTS)) {
    if (c.in && c.out) assert.ok(c.in.position === c.out.position || (c.in.position !== "QB" && c.out.position !== "QB"), `${c.in.name} over ${c.out.name}`);
  }
});

test("a QB can replace a WR only through a superflex spot", () => {
  const b = [P("QB1", "QB", 20), P("WR1", "WR", 15), P("QB2", "QB", 10)];
  const a = [P("QB1", "QB", 20), P("QB2", "QB", 10), P("QB3", "QB", 18)];
  const sf = lineupChanges(b, a, ["QB", "SUPER_FLEX"] as any).map(c => `${c.in?.name}>${c.out?.name}`);
  assert.deepEqual(sf, ["QB3>WR1"]);
});
