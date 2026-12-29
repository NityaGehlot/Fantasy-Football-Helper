import { test } from "node:test";
import assert from "node:assert/strict";
import { parseChatReply, parseSpans } from "../app/services/chatFormat";

test("bold spans", () => {
  assert.deepEqual(parseSpans("**Trade 1** with x"), [{ text: "Trade 1", bold: true }, { text: " with x", bold: false }]);
});

test("bullets, numbers, headings and single gaps", () => {
  const lines = parseChatReply("## Best\n• Give: A\n\n\n2. Next\nplain\n\n");
  assert.deepEqual(lines.map(l => l.kind), ["heading", "bullet", "gap", "bullet", "text"]);
  assert.equal((lines[3] as any).marker, "2.");
});

test("gains, losses, injuries and warnings get a tone", () => {
  const spans = parseSpans("Your lineup +12.7 pts/week · theirs -0.4 · Bijan (RB, 12.6 pts/g, out)");
  const tones = spans.filter(s => s.tone).map(s => `${s.text}:${s.tone}`);
  assert.deepEqual(tones, ["+12.7:good", "-0.4:bad", "out:bad"]);
  assert.equal(parseSpans("Watch out: he is hurt")[0].tone, "warn");
  assert.equal(parseSpans("Smith-Njigba 2-3 reasons").some(s => s.tone), false);
});

test("a line that is all bold is a title", () => {
  assert.equal(parseChatReply("**Trade 1 with x**")[0].kind, "heading");
});
