import { test } from "node:test";
import assert from "node:assert/strict";
import { CASES } from "../../scripts/ai-eval/cases";
import { detectIntent } from "../../app/backend/services/intent";

test("test questions cover every kind and have unique ids", () => {
  assert.ok(CASES.length >= 15 && CASES.length <= 20);
  assert.equal(new Set(CASES.map(c => c.id)).size, CASES.length);
  for (const k of ["start_sit", "waiver", "trade", "draft", "general"]) assert.ok(CASES.some(c => c.kind === k), k);
});

for (const c of CASES) {
  test(`question is sorted as ${c.kind}: ${c.id}`, () => {
    assert.equal(detectIntent(c.question), c.kind);
  });
}
