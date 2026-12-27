// app/services/localAi.ts
// Talks to the free AI the user runs on their own computer (Ollama at localhost:11434).
// The hosted server has no AI: it builds the question and the browser sends it here.

import { LLM_OPTIONS } from "./llmOptions";

export type LocalAiSettings = { enabled: boolean; url: string; model: string };
export const DEFAULT_LOCAL_AI: LocalAiSettings = { enabled: false, url: "http://localhost:11434", model: "mistral" };
const STORAGE_KEY = "ffh_local_ai_v1";

type FetchFn = typeof fetch;

const storage = () => require("@react-native-async-storage/async-storage").default;

export async function getLocalAiSettings(): Promise<LocalAiSettings> {
  try {
    const raw = await storage().getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT_LOCAL_AI, ...JSON.parse(raw) } : DEFAULT_LOCAL_AI;
  } catch {
    return DEFAULT_LOCAL_AI;
  }
}

const listeners = new Set<(s: LocalAiSettings) => void>();
export function onLocalAiSettings(fn: (s: LocalAiSettings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function saveLocalAiSettings(s: LocalAiSettings): Promise<void> {
  await storage().setItem(STORAGE_KEY, JSON.stringify(s));
  listeners.forEach(fn => fn(s));
}

export type LocalAiCheck =
  | { ok: true; models: string[] }
  | { ok: false; reason: "not-running" | "blocked" | "no-model"; models?: string[] };

const hasModel = (models: string[], wanted: string) =>
  models.some(m => m === wanted || m.startsWith(`${wanted}:`));

/** Is the AI reachable from this site, and is the chosen model installed? */
export async function checkLocalAi(settings: LocalAiSettings, fetchFn: FetchFn = fetch): Promise<LocalAiCheck> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), 4000);
  try {
    // A browser blocks the answer when Ollama doesn't allow this site, which looks the same as
    // "not running"; the setup screen's message covers both.
    const res = await fetchFn(`${settings.url}/api/tags`, { signal: controller?.signal } as any);
    if (res.status === 403) return { ok: false, reason: "blocked" };
    if (!res.ok) return { ok: false, reason: "not-running" };
    const data = (await res.json().catch(() => ({}))) as { models?: { name?: string }[] };
    const models = (data.models ?? []).map(m => String(m.name ?? "")).filter(Boolean);
    if (!hasModel(models, settings.model)) return { ok: false, reason: "no-model", models };
    return { ok: true, models };
  } catch {
    return { ok: false, reason: "not-running" };
  } finally {
    clearTimeout(timer);
  }
}

/** Ask the local AI and pass the text so far to onText as it's written. Throws on failure. */
export async function streamLocalAi(
  prompt: string,
  settings: LocalAiSettings,
  onText: (textSoFar: string) => void,
  fetchFn: FetchFn = fetch
): Promise<string> {
  const res = await fetchFn(`${settings.url}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: settings.model, prompt, stream: true, keep_alive: "30m", options: LLM_OPTIONS }),
  });
  const reader = (res as any).body?.getReader?.();
  if (!res.ok || !reader) throw new Error(`Local AI error ${res.status}`);

  const decoder = new TextDecoder();
  let text = "";
  let buffered = "";
  let done = false;
  const handleLine = (line: string) => {
    if (!line.trim()) return;
    let data: any;
    try {
      data = JSON.parse(line);
    } catch {
      return; // skip a malformed line rather than fail the answer
    }
    if (data?.error) throw new Error(String(data.error));
    if (data?.response) {
      text += data.response;
      onText(text);
    }
    if (data?.done) done = true;
  };
  while (!done) {
    const { done: end, value } = await reader.read();
    if (end) break;
    buffered += decoder.decode(value, { stream: true });
    const lines = buffered.split("\n");
    buffered = lines.pop() ?? "";
    lines.forEach(handleLine);
  }
  buffered += decoder.decode();
  handleLine(buffered);
  // Ollama ends every answer with done:true; a stream that just stops means it quit mid-answer.
  if (!done) throw new Error("Local AI stopped before finishing");
  return text;
}
