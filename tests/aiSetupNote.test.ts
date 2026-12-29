import { test } from "node:test";
import assert from "node:assert/strict";
import { splitAiSetupNote } from "../app/services/aiSetupNote";
import { NO_AI_NOTE, NO_AI_GENERAL } from "../app/backend/services/chatReply";

test("the server's setup line becomes a setup card", () => {
  const r = splitAiSetupNote(NO_AI_GENERAL + NO_AI_NOTE);
  assert.equal(r.note, "setup");
  assert.equal(r.text, NO_AI_GENERAL);
});

test("a reply that is only the setup line leaves no text", () => {
  assert.deepEqual(splitAiSetupNote(NO_AI_NOTE.trim()), { text: "", note: "setup" });
});

test("an unreachable AI gets its own card", () => {
  assert.equal(splitAiSetupNote("⚠️ Couldn't reach the AI on your computer. Check Settings › Use AI on your computer.").note, "unreachable");
});

test("ordinary replies are left alone", () => {
  assert.deepEqual(splitAiSetupNote("Start Bijan."), { text: "Start Bijan.", note: null });
});
