import { test } from "node:test";
import assert from "node:assert/strict";
import { checkLocalAi, streamLocalAi, DEFAULT_LOCAL_AI } from "../app/services/localAi";
import { streamFantasyChatResponse, FALLBACK_NOTE } from "../app/services/FantasyChatbot";

const on = { ...DEFAULT_LOCAL_AI, enabled: true };
const json = (body: any, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const ndjson = (chunks: string[], status = 200) =>
  new Response(
    new ReadableStream({
      start(c) {
        const enc = new TextEncoder();
        chunks.forEach(ch => c.enqueue(enc.encode(ch)));
        c.close();
      },
    }),
    { status }
  );

test("checkLocalAi: the four outcomes", async () => {
  const down = async () => {
    throw new TypeError("Failed to fetch");
  };
  assert.deepEqual(await checkLocalAi(on, down as any), { ok: false, reason: "not-running" });
  assert.deepEqual(await checkLocalAi(on, (async () => new Response("", { status: 403 })) as any), {
    ok: false,
    reason: "blocked",
  });
  const tags = (names: string[]) => (async () => json({ models: names.map(name => ({ name })) })) as any;
  assert.deepEqual(await checkLocalAi(on, tags(["llama3:latest"])), {
    ok: false,
    reason: "no-model",
    models: ["llama3:latest"],
  });
  assert.deepEqual(await checkLocalAi(on, tags(["mistral:latest", "llama3:latest"])), {
    ok: true,
    models: ["mistral:latest", "llama3:latest"],
  });
});

test("streamLocalAi: parses NDJSON split mid-line", async () => {
  let sent: any = null;
  const fetchFn = (async (_url: string, init: any) => {
    sent = JSON.parse(init.body);
    return ndjson(['{"response":"Hel', 'lo"}\n{"response":" world"}\n{"done":true}\n']);
  }) as any;
  const seen: string[] = [];
  const text = await streamLocalAi("P", on, t => seen.push(t), fetchFn);
  assert.equal(text, "Hello world");
  assert.deepEqual(seen, ["Hello", "Hello world"]);
  assert.equal(sent.model, "mistral");
  assert.equal(sent.stream, true);
  assert.deepEqual(sent.options, { temperature: 0.3, num_ctx: 6144, num_predict: 800 });
});

// A fetch stub that answers the backend and the local AI differently
function router(backend: () => Response | Promise<Response>, local: () => Response | Promise<Response>) {
  const calls: string[] = [];
  const fn = (async (url: string, init: any) => {
    calls.push(url);
    if (url.startsWith("http://localhost:11434")) return local();
    (fn as any).lastBody = JSON.parse(init.body);
    return backend();
  }) as any;
  return Object.assign(fn, { calls });
}
const deps = (fetchFn: any, extra: any = {}) => ({
  fetchFn,
  settings: on,
  baseUrl: "https://api.example.com",
  wait: async () => {},
  ...extra,
});
const promptBody = { mode: "prompt", prompt: "P", prefix: "Lineup:\n", fallback: "Start A." };

test("chat: prompt mode streams the local answer after the prefix", async () => {
  const f = router(() => json(promptBody), () => ndjson(['{"response":"Because."}\n{"done":true}\n']));
  const seen: string[] = [];
  const reply = await streamFantasyChatResponse("q", t => seen.push(t), undefined, null, deps(f));
  assert.equal(f.lastBody.localAi, true);
  assert.equal(seen[0], "Lineup:\n");
  assert.equal(reply, "Lineup:\nBecause.");
});

test("chat: local AI fails before any text → prefix + fallback + note", async () => {
  const f = router(() => json(promptBody), () => {
    throw new TypeError("Failed to fetch");
  });
  const reply = await streamFantasyChatResponse("q", () => {}, undefined, null, deps(f));
  assert.equal(reply, "Lineup:\nStart A." + FALLBACK_NOTE);
});

test("chat: local AI fails after some text → text so far + note", async () => {
  const f = router(() => json(promptBody), () =>
    new Response(
      (() => {
        let sent = false;
        return new ReadableStream({
          pull(c) {
            if (!sent) {
              sent = true;
              c.enqueue(new TextEncoder().encode('{"response":"Hello"}\n'));
            } else c.error(new Error("connection lost"));
          },
        });
      })()
    )
  );
  const reply = await streamFantasyChatResponse("q", () => {}, undefined, null, deps(f));
  assert.equal(reply, "Lineup:\nHello\n\nStart A." + FALLBACK_NOTE);
});

test("chat: an old-style {reply} is still returned", async () => {
  const f = router(() => json({ reply: "Quick answer" }), () => json({}));
  assert.equal(await streamFantasyChatResponse("q", () => {}, undefined, null, deps(f)), "Quick answer");
});

test("chat: a sleeping server gets one retry, with a waking-up message", async () => {
  let n = 0;
  const f = router(() => (++n === 1 ? new Response("", { status: 503 }) : json({ reply: "Done" })), () => json({}));
  const seen: string[] = [];
  let waited = 0;
  const reply = await streamFantasyChatResponse("q", t => seen.push(t), undefined, null, deps(f, { wait: async (ms: number) => { waited = ms; } }));
  assert.equal(reply, "Done");
  assert.equal(n, 2);
  assert.equal(waited, 10000);
  assert.ok(seen.includes("Waking up the server…"));
});

test("chat: local AI off → localAi false is sent", async () => {
  const f = router(() => json({ reply: "Computed" }), () => json({}));
  await streamFantasyChatResponse("q", () => {}, undefined, null, deps(f, { settings: DEFAULT_LOCAL_AI }));
  assert.equal(f.lastBody.localAi, false);
});

test("app and server use the same model settings", async () => {
  const app = await import("../app/services/llmOptions");
  const server = await import("../app/backend/services/llm");
  assert.deepEqual(app.LLM_OPTIONS, server.LLM_OPTIONS);
});

test("chat: Ollama closes the stream without finishing → treated as a failure", async () => {
  const f = router(() => json(promptBody), () => ndjson(['{"response":"Half a sen"}\n']));
  const reply = await streamFantasyChatResponse("q", () => {}, undefined, null, deps(f));
  assert.equal(reply, "Lineup:\nHalf a sen\n\nStart A." + FALLBACK_NOTE);
});

test("chat: a sleeping server is retried for about 90 s", async () => {
  let n = 0;
  const f = router(() => {
    n++;
    if (n === 2) throw new TypeError("Failed to fetch");
    return n < 4 ? new Response("", { status: 502 }) : json({ reply: "Awake" });
  }, () => json({}));
  const waits: number[] = [];
  const reply = await streamFantasyChatResponse("q", () => {}, undefined, null, deps(f, { wait: async (ms: number) => { waits.push(ms); } }));
  assert.equal(reply, "Awake");
  assert.deepEqual(waits, [10000, 20000, 30000]);
});

test("chat: still asleep after every retry → clear message", async () => {
  const f = router(() => new Response("", { status: 503 }), () => json({}));
  const waits: number[] = [];
  const reply = await streamFantasyChatResponse("q", () => {}, undefined, null, deps(f, { wait: async (ms: number) => { waits.push(ms); } }));
  assert.deepEqual(waits, [10000, 20000, 30000, 30000]);
  assert.match(reply, /server is still waking up/i);
});

test("chat: the Stop signal is passed to the request", async () => {
  let seenSignal: any = null;
  const ctrl = new AbortController();
  const fetchFn: any = async (_url: string, init: any) => {
    seenSignal = init?.signal;
    return new Response(JSON.stringify({ reply: "Quick answer" }), { headers: { "content-type": "application/json" } });
  };
  await streamFantasyChatResponse("q", () => {}, undefined, null, {
    fetchFn, baseUrl: "http://localhost:3000", settings: { ...DEFAULT_LOCAL_AI, enabled: false }, signal: ctrl.signal,
  } as any);
  assert.equal(seenSignal, ctrl.signal);
});
