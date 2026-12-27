import { test } from "node:test";
import assert from "node:assert/strict";
import { llmConfig, anthropicParams, textFromMessage } from "../../app/backend/services/llm";

test("default provider is today's local Mistral at 0.3", () => {
  assert.deepEqual(llmConfig({}), { provider: "ollama", model: "mistral:latest", temperature: 0.3 });
  assert.equal(llmConfig({ OLLAMA_MODEL: "llama3" }).model, "llama3");
});

test("LLM_TEMPERATURE overrides only with a number from 0 to 1", () => {
  assert.equal(llmConfig({ LLM_TEMPERATURE: "0" }).temperature, 0);
  assert.equal(llmConfig({ LLM_TEMPERATURE: "abc" }).temperature, 0.3);
  assert.equal(llmConfig({ LLM_TEMPERATURE: "5" }).temperature, 0.3);
});

test("anthropic provider defaults to Haiku 5.5", () => {
  const c = llmConfig({ LLM_PROVIDER: "anthropic" });
  assert.equal(c.provider, "anthropic");
  assert.equal(c.model, "claude-haiku-5-5");
  assert.equal(llmConfig({ LLM_PROVIDER: "anthropic", ANTHROPIC_MODEL: "claude-sonnet-5-6" }).model, "claude-sonnet-5-6");
  assert.equal(llmConfig({ LLM_PROVIDER: "nope" }).provider, "ollama");
});

test("Claude requests: one user message, low effort, no sampling params", () => {
  const p = anthropicParams("hello", llmConfig({ LLM_PROVIDER: "anthropic" }));
  assert.equal(p.model, "claude-haiku-5-5");
  assert.equal(p.max_tokens, 4000);
  assert.deepEqual(p.messages, [{ role: "user", content: "hello" }]);
  assert.deepEqual(p.output_config, { effort: "low" });
  assert.equal("temperature" in p, false);
  assert.equal("fallbacks" in p, false); // Haiku has no server-side fallback
});

test("Sonnet requests carry the default refusal fallback", () => {
  const p = anthropicParams("hi", llmConfig({ LLM_PROVIDER: "anthropic", ANTHROPIC_MODEL: "claude-sonnet-5-6" }));
  assert.deepEqual(p.betas, ["server-side-fallback-2026-07-01"]);
  assert.equal(p.fallbacks, "default");
});

test("only text blocks make the answer; a refusal with no text throws", () => {
  assert.equal(textFromMessage({ stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: "A" }, { type: "text", text: "B" }] }), "AB");
  assert.throws(() => textFromMessage({ stop_reason: "refusal", content: [] }), /refus/);
});

test("LLM_PROVIDER=none: no model on the server", async () => {
  const { generateWithLLM, streamWithLLM } = await import("../../app/backend/services/llm");
  assert.equal(llmConfig({ LLM_PROVIDER: "none" }).provider, "none");
  const prev = process.env.LLM_PROVIDER;
  process.env.LLM_PROVIDER = "none";
  try {
    await assert.rejects(generateWithLLM("hi"), /No AI model on this server/);
    await assert.rejects(streamWithLLM("hi", () => {}), /No AI model on this server/);
  } finally {
    if (prev === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = prev;
  }
});
