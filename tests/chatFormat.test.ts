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
