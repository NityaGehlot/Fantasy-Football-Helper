import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";

const read = (p: string) => fs.readFileSync(p, "utf8");

test("render.yaml: free plan, no AI on the server, no Claude key", () => {
  const y = read("render.yaml");
  assert.match(y, /plan:\s*free/);
  assert.match(y, /rootDir:\s*app\/backend/);
  assert.match(y, /key:\s*LLM_PROVIDER\s*\n\s*value:\s*"?none"?/);
  assert.match(y, /healthCheckPath:\s*\//);
  assert.ok(!/ANTHROPIC/i.test(y));
});

test("Dockerfile (backup host): no AI on the server, Hugging Face port", () => {
  const d = read("app/backend/Dockerfile");
  assert.match(d, /LLM_PROVIDER=none/);
  assert.match(d, /PORT=7860/);
  assert.match(d, /EXPOSE 7860/);
  assert.ok(!/ANTHROPIC/i.test(d));
});

test("Pages build passes the server address from the API_URL variable", () => {
  assert.match(read(".github/workflows/deploy-pages.yml"), /EXPO_PUBLIC_API_URL:\s*\$\{\{\s*vars\.API_URL\s*\}\}/);
});

test("wakeServer: pings a hosted server once, never a local one, never throws", async () => {
  const { wakeServer } = await import("../app/services/apiBaseUrl");
  const calls: string[] = [];
  const fetchFn = (async (u: string) => {
    calls.push(u);
    throw new Error("asleep");
  }) as any;
  wakeServer("https://ffh-api.onrender.com", fetchFn);
  wakeServer("http://127.0.0.1:4000", fetchFn);
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(calls, ["https://ffh-api.onrender.com/"]);
});

test("wake state: waking while the first ping is out, awake after it answers", async () => {
  const { wakeServer, getWakeState, onWakeState } = await import("../app/services/apiBaseUrl");
  let resolve!: (r: Response) => void;
  const fetchFn = (() => new Promise<Response>(r => (resolve = r))) as any;
  const seen: string[] = [];
  const off = onWakeState(s => seen.push(s));
  wakeServer("https://ffh-api.onrender.com", fetchFn, 0);
  await new Promise(r => setTimeout(r, 5));
  assert.equal(getWakeState(), "waking");
  resolve(new Response("{}", { status: 200 }));
  await new Promise(r => setTimeout(r, 5));
  assert.equal(getWakeState(), "awake");
  assert.deepEqual(seen, ["waking", "awake"]);
  off();
});
