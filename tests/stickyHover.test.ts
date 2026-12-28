import { test } from "node:test";
import assert from "node:assert/strict";
import { createStickyHover } from "../app/services/stickyHover";

function fakeTimers() {
  let now = 0; const q: { at: number; fn: () => void; id: number }[] = []; let n = 0;
  return {
    set: (fn: () => void, ms: number) => { const id = ++n; q.push({ at: now + ms, fn, id }); return id as any; },
    clear: (id: any) => { const i = q.findIndex(t => t.id === id); if (i >= 0) q.splice(i, 1); },
    advance: (ms: number) => { now += ms; for (const t of q.filter(t => t.at <= now)) { q.splice(q.indexOf(t), 1); t.fn(); } },
  };
}

test("shows at once, hides only after the mouse has been away for the delay", () => {
  const t = fakeTimers(); const seen: (string | null)[] = [];
  const h = createStickyHover(v => seen.push(v), 500, t.set, t.clear);
  h.enter("a"); assert.deepEqual(seen, ["a"]);
  h.leave("a"); t.advance(300); assert.deepEqual(seen, ["a"]);
  t.advance(250); assert.deepEqual(seen, ["a", null]);
});

test("moving from the row onto its button keeps it shown", () => {
  const t = fakeTimers(); const seen: (string | null)[] = [];
  const h = createStickyHover(v => seen.push(v), 500, t.set, t.clear);
  h.enter("a"); h.leave("a"); t.advance(100); h.enter("a"); t.advance(1000);
  assert.deepEqual(seen, ["a"]);
});

test("hovering another row switches right away", () => {
  const t = fakeTimers(); const seen: (string | null)[] = [];
  const h = createStickyHover(v => seen.push(v), 500, t.set, t.clear);
  h.enter("a"); h.leave("a"); h.enter("b"); t.advance(1000);
  assert.deepEqual(seen, ["a", "b"]);
});

test("row and button are separate sources: leaving the button back onto the row keeps it shown", () => {
  const t = fakeTimers(); const seen: (string | null)[] = [];
  const h = createStickyHover(v => seen.push(v), 500, t.set, t.clear);
  h.enter("a", "row");
  // onto the button: the row reports it ended first, then the button starts
  h.leave("a", "row"); h.enter("a", "button");
  // back onto the row: the row starts first, then the button reports it ended
  h.enter("a", "row"); h.leave("a", "button");
  t.advance(2000);
  assert.deepEqual(seen, ["a"]);
  h.leave("a", "row"); t.advance(600);
  assert.deepEqual(seen, ["a", null]);
});
