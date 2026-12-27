// scripts/ai-eval/tape.ts
// Record / replay every outbound node-fetch call the backend makes (Sleeper, stats, injuries,
// schedule, news), so AI test runs always see the same league data. Calls to the AI model
// itself are never taped.

import fs from "fs";
import path from "path";
import zlib from "zlib";

type Entry = { status: number; body: string };
type Tape = Record<string, Entry>;

const MODEL_HOSTS = ["127.0.0.1:11434", "localhost:11434", "api.anthropic.com"];
const isModelCall = (url: string) => MODEL_HOSTS.some(h => url.includes(`//${h}`));

const backendFetchModule = () =>
  require(require.resolve("node-fetch", { paths: [path.join(__dirname, "../../app/backend")] }));

function respond(e: Entry) {
  return {
    ok: e.status >= 200 && e.status < 300,
    status: e.status,
    statusText: String(e.status),
    headers: { get: () => null },
    text: async () => e.body,
    json: async () => JSON.parse(e.body),
  };
}

export function loadTape(file: string): Tape {
  if (!fs.existsSync(file)) return {};
  const raw = fs.readFileSync(file);
  return JSON.parse((file.endsWith(".gz") ? zlib.gunzipSync(raw) : raw).toString("utf8"));
}

export function saveTape(file: string, tape: Tape): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const json = Buffer.from(JSON.stringify(tape));
  fs.writeFileSync(file, file.endsWith(".gz") ? zlib.gzipSync(json, { level: 9 }) : json);
}

/**
 * A fetch that records into / replays from `tape`. Model calls always go to `real`.
 * Kept separate from installTape so it can be tested without the backend's node-fetch.
 */
export function tapedFetch(mode: "record" | "replay", tape: Tape, real: (url: any, init?: any) => Promise<any>) {
  return async (input: any, init?: any) => {
    const url = String(typeof input === "string" ? input : input?.url ?? input);
    if (isModelCall(url)) return real(input, init);
    const key = `${(init?.method || "GET").toUpperCase()} ${url}`;
    if (mode === "replay") {
      const hit = tape[key];
      if (!hit) throw new Error(`Tape miss: ${key}`);
      return respond(hit);
    }
    const res = await real(input, init);
    const body = await res.text();
    tape[key] = { status: res.status, body };
    return respond(tape[key]);
  };
}

/**
 * Replace the backend's node-fetch (v2, CommonJS). Must run before the calls are made (modules
 * call `node_fetch_1.default(...)` at call time, so swapping `default` reroutes them).
 */
export function installTape(mode: "record" | "replay", file: string, base?: (url: any, init?: any) => Promise<any>) {
  const mod = backendFetchModule();
  const original = mod.default;
  const tape: Tape = loadTape(file);
  mod.default = tapedFetch(mode, tape, base ?? original);

  return {
    tape,
    save() {
      saveTape(file, tape);
    },
    uninstall() {
      mod.default = original;
    },
  };
}
