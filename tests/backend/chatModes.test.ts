import { test } from "node:test";
import assert from "node:assert/strict";
import { chatReply, NO_AI_NOTE, NO_AI_GENERAL } from "../../app/backend/services/chatReply";

const base = { prompt: "P", prefix: "Lineup:\n", fallback: "Start A." };

test("chatReply: a server with a model answers itself", () => {
  assert.deepEqual(chatReply({ ...base, localAi: true, provider: "ollama" }), { kind: "model" });
  assert.deepEqual(chatReply({ ...base, localAi: false, provider: "anthropic" }), { kind: "model" });
});

test("chatReply: no model + local AI → prompt for the browser", () => {
  assert.deepEqual(chatReply({ ...base, localAi: true, provider: "none" }), {
    kind: "prompt",
    body: { mode: "prompt", prompt: "P", prefix: "Lineup:\n", fallback: "Start A." },
  });
});

test("chatReply: no model, no local AI → computed answer with one setup note", () => {
  const r = chatReply({ ...base, localAi: false, provider: "none" });
  assert.deepEqual(r, { kind: "reply", body: { reply: "Lineup:\nStart A." + NO_AI_NOTE } });
  const g = chatReply({ prompt: "P", prefix: "", fallback: "", localAi: false, provider: "none" });
  assert.equal(g.kind, "reply");
  const text = (g as any).body.reply as string;
  assert.ok(text.startsWith(NO_AI_GENERAL));
  assert.equal(text.split("Use AI on your computer").length - 1, 1);
  assert.match(NO_AI_GENERAL, /Who should I start this week\?/);
  assert.match(NO_AI_GENERAL, /Any good waiver pickups\?/);
  assert.match(NO_AI_GENERAL, /Give me trade ideas/);
});
