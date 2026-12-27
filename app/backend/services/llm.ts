// app/backend/services/llm.ts
// Single place that talks to the AI model: local Ollama (default) or Claude.
//   LLM_PROVIDER=ollama|anthropic|none (default ollama). "none" is the hosted setup: the server
//   calls no model, and the browser asks the AI on the user's own computer instead.
//   OLLAMA_URL / OLLAMA_MODEL, ANTHROPIC_MODEL (default claude-haiku-5-5)
//   LLM_TEMPERATURE: 0-1, overrides 0.3 for Ollama (test runs use 0). Claude models take no
//   sampling settings, so it doesn't apply there.
//
// Ollama speed settings:
// - keep_alive keeps the model in memory between questions (Ollama unloads it after 5 min
//   by default, and reloading adds several seconds to the next answer).
// - num_ctx is large enough for the whole prompt; Ollama's 2048 default could cut off the
//   start of longer prompts, which is where the accuracy rules are.
// - num_predict caps answer length so a rambling answer can't take minutes.
// - A lower temperature keeps answers closer to the provided numbers.

import fetch from "node-fetch";
import type Anthropic from "@anthropic-ai/sdk"; // types only; the SDK itself loads in claude()

const OLLAMA_URL = process.env.OLLAMA_URL || "http://127.0.0.1:11434";

export const LLM_OPTIONS = {
  temperature: 0.3,
  num_ctx: 6144,
  num_predict: 800,
};

export type LLMConfig = { provider: "ollama" | "anthropic" | "none"; model: string; temperature: number };

export const NO_MODEL_ERROR = "No AI model on this server";

export function llmConfig(env: Record<string, string | undefined> = process.env): LLMConfig {
  const provider = env.LLM_PROVIDER === "anthropic" ? "anthropic" : env.LLM_PROVIDER === "none" ? "none" : "ollama";
  const t = env.LLM_TEMPERATURE !== undefined && env.LLM_TEMPERATURE.trim() !== "" ? Number(env.LLM_TEMPERATURE) : NaN;
  const temperature = Number.isFinite(t) && t >= 0 && t <= 1 ? t : LLM_OPTIONS.temperature;
  const model =
    provider === "anthropic" ? env.ANTHROPIC_MODEL || "claude-haiku-5-5" : provider === "none" ? "" : env.OLLAMA_MODEL || "mistral:latest";
  return { provider, model, temperature };
}

// ---------- Claude ----------

/** The Messages request for one question. Effort is low: these are short write-ups of numbers
 *  the code already worked out. max_tokens leaves room for thinking; length is set in the prompt. */
export function anthropicParams(prompt: string, cfg: LLMConfig): Record<string, any> {
  const params: Record<string, any> = {
    model: cfg.model,
    max_tokens: 4000,
    messages: [{ role: "user", content: prompt }],
    output_config: { effort: "low" },
  };
  // A declined request re-runs on a fallback model inside the same call (not available on Haiku).
  if (cfg.model.startsWith("claude-sonnet") || cfg.model.startsWith("claude-opus")) {
    params.betas = ["server-side-fallback-2026-07-01"];
    params.fallbacks = "default";
  }
  return params;
}

export function textFromMessage(msg: { stop_reason?: string | null; content: any[] }): string {
  const text = msg.content.filter(b => b?.type === "text").map(b => String(b.text ?? "")).join("");
  if (!text && msg.stop_reason === "refusal") throw new Error("LLM refused the request");
  return text;
}

let client: Anthropic | null = null;
const claude = () => {
  // In a cloud session the network proxy adds the real key, so a placeholder is fine there.
  if (!client) {
    // Loaded on first use, so code and tests that only import this file don't need the SDK
    // installed (CI installs only the app's packages, not the backend's).
    const { default: AnthropicSdk } = require("@anthropic-ai/sdk") as typeof import("@anthropic-ai/sdk");
    client = new AnthropicSdk({ apiKey: process.env.ANTHROPIC_API_KEY || "placeholder-key-added-by-proxy", maxRetries: 2, timeout: 60_000 });
  }
  return client;
};

/** Token counts from the last Claude answer (for cost reports). */
export const lastUsage: { input: number; output: number } = { input: 0, output: 0 };

async function claudeGenerate(prompt: string, cfg: LLMConfig): Promise<string> {
  const msg: any = await claude().beta.messages.create(anthropicParams(prompt, cfg) as any);
  lastUsage.input = msg.usage?.input_tokens ?? 0;
  lastUsage.output = msg.usage?.output_tokens ?? 0;
  return textFromMessage(msg);
}

async function claudeStream(prompt: string, cfg: LLMConfig, onToken: (text: string) => void): Promise<string> {
  const stream: any = claude().beta.messages.stream(anthropicParams(prompt, cfg) as any);
  let full = "";
  for await (const event of stream) {
    if (event.type === "content_block_delta" && event.delta?.type === "text_delta") {
      full += event.delta.text;
      onToken(event.delta.text);
    }
  }
  const final = await stream.finalMessage();
  lastUsage.input = final.usage?.input_tokens ?? 0;
  lastUsage.output = final.usage?.output_tokens ?? 0;
  if (!full) return textFromMessage(final);
  return full;
}

// ---------- Ollama ----------

function requestBody(prompt: string, stream: boolean, temperature?: number) {
  const cfg = llmConfig();
  return JSON.stringify({
    model: cfg.model,
    prompt,
    stream,
    keep_alive: "30m",
    options: { ...LLM_OPTIONS, temperature: temperature ?? cfg.temperature },
  });
}

export async function generateWithLLM(prompt: string, temperature?: number): Promise<string> {
  const cfg = llmConfig();
  if (cfg.provider === "none") throw new Error(NO_MODEL_ERROR);
  if (cfg.provider === "anthropic") return claudeGenerate(prompt, cfg);
  const response = await fetch(`${OLLAMA_URL}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: requestBody(prompt, false, temperature),
  });

  if (!response.ok) {
    throw new Error(`Ollama error ${response.status}: ${await response.text()}`);
  }

  const data = (await response.json()) as { response?: string };
  return data.response ?? "";
}

/**
 * Stream the answer token by token. Ollama sends one JSON object per line:
 * {"response":"text","done":false}. Calls onToken for each piece and returns the full text.
 */
export async function streamWithLLM(prompt: string, onToken: (text: string) => void): Promise<string> {
  const cfg = llmConfig();
  if (cfg.provider === "none") throw new Error(NO_MODEL_ERROR);
  if (cfg.provider === "anthropic") return claudeStream(prompt, cfg, onToken);
  const response = await fetch(`${OLLAMA_URL}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: requestBody(prompt, true),
  });
  if (!response.ok || !response.body) {
    throw new Error(`Ollama error ${response.status}: ${await response.text()}`);
  }

  let full = "";
  let buffered = "";
  const handleLine = (line: string) => {
    if (!line.trim()) return;
    try {
      const piece = JSON.parse(line)?.response ?? "";
      if (piece) {
        full += piece;
        onToken(piece);
      }
    } catch {
      // ignore a malformed line rather than failing the whole answer
    }
  };

  for await (const chunk of response.body as any as AsyncIterable<Buffer>) {
    buffered += chunk.toString("utf8");
    const lines = buffered.split("\n");
    buffered = lines.pop() ?? "";
    lines.forEach(handleLine);
  }
  handleLine(buffered);
  return full;
}

/** Warm the model up so the first real question doesn't pay the load time. */
export async function warmUpLLM(): Promise<void> {
  if (llmConfig().provider !== "ollama") return;
  try {
    await fetch(`${OLLAMA_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: llmConfig().model, prompt: "", keep_alive: "30m" }),
    });
  } catch {
    // Ollama isn't running; the chat route reports that when it's actually used.
  }
}
