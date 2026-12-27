# Free Hosting + Local AI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the backend online for free with no AI on the server, and let the hosted site use
a free Ollama model on the user's own computer, with computed answers when there is none.

**Architecture:** The server gains a "no model" mode (`LLM_PROVIDER=none`) in which
`/fantasy-chat` returns the built prompt for the browser to send to `localhost:11434`, or a
computed answer when the browser has no local AI. A new app service talks to Ollama; a setup
screen walks users through installing it. Hosting configs (Render + Docker backup) and a guide
for the owner finish it; the Pages build reads the server URL from a repo variable.

**Tech Stack:** Express/TypeScript backend, Expo web (React Native Web), node:test, Ollama HTTP API.

**Spec:** `docs/superpowers/specs/2026-12-27-free-hosting-local-ai-design.md`

## Global Constraints

- No money: no payment method anywhere; the server never calls a paid AI (`LLM_PROVIDER=none` in hosted config); no Claude key in configs.
- Server port: `process.env.PORT`, default `4000`.
- Ollama: `http://localhost:11434`, default model `mistral`, options = backend `LLM_OPTIONS` (temperature 0.3, num_ctx 6144, num_predict 800).
- Allowed origin in all instructions: `OLLAMA_ORIGINS=https://nityagehlot.github.io` (never `*`).
- Model download size in copy: about 4.4 GB; RAM: 8 GB or more.
- Copy: plain words, sentence case, no jargon ("AI on your computer", not "local LLM inference").
- Commit on local main; push only when the user asks.

## Review Focus

1. Ollama running but the site not allowed (403 / CORS error) → the test button says "Ollama is running but doesn't allow this site yet" and chat falls back to computed answers, not "Failed to reach chatbot".
2. Local AI connected but the model isn't installed (`mistral` missing) → test says which command to run; chat falls back instead of hanging.
3. Server asleep (cold start, ~1 min) → chat shows "Waking up the server…" and retries once instead of an instant error.
4. Ollama stops mid-answer → the message keeps the streamed text and appends the fallback note, not an error replacing it.
5. Older server (no `mode: "prompt"` support) talking to a new app, or the reverse → the app still shows the server's normal reply.

---

### Task 1: Server: no-model mode and hosting basics

**Files:**
- Modify: `app/backend/services/llm.ts`, `app/backend/routes.ts`, `app/backend/chatbotProxy.ts`
- Test: `tests/backend/llm.test.ts`, new `tests/backend/chatModes.test.ts`

**Interfaces — Produces:**
- `llmConfig(env)` accepts `LLM_PROVIDER=none` → `{ provider: "none", model: "", temperature }`; `generateWithLLM`/`streamWithLLM` throw `Error("No AI model on this server")` for it; `warmUpLLM()` does nothing.
- `chatReply(opts: { prompt: string; prefix: string; fallback: string; localAi: boolean; provider: string }): { kind: "model" } | { kind: "prompt"; body: { mode: "prompt"; prompt: string; prefix: string; fallback: string } } | { kind: "reply"; body: { reply: string } }` in a new `app/backend/services/chatReply.ts` (pure).
  - provider ≠ none → `{kind:"model"}` (today's path, unchanged).
  - none + localAi → `{kind:"prompt", ...}`.
  - none + !localAi → `{kind:"reply", body:{reply: prefix + (fallback || NO_AI_GENERAL) + NO_AI_NOTE}}`.
- `NO_AI_NOTE = "\n\nWant a written explanation? Set up free AI on your computer: Settings › Use AI on your computer."`; `NO_AI_GENERAL` = one sentence saying this question needs the AI, then 3 example questions that work without it ("Who should I start this week?", "Any good waiver pickups?", "Give me trade ideas").
- `/fantasy-chat` reads `localAi?: boolean` from the body and routes through `chatReply` in `answer()`.
- `/app-help` with provider none → `{ reply: null }` without calling a model.
- Server listens on `Number(process.env.PORT) || 4000`.

- [ ] Step 1: Tests: `llmConfig({LLM_PROVIDER:"none"}).provider === "none"`; `generateWithLLM` rejects with "No AI model on this server" under none; the three `chatReply` cases with exact bodies (prefix kept first; `NO_AI_NOTE` appended once).
- [ ] Step 2: Run `npm test` → the new tests fail.
- [ ] Step 3: Implement. Logs in `answer()` name the provider ("❌ AI error (ollama)") instead of "Ollama error".
- [ ] Step 4: `npm test` and `npm run typecheck` pass.

### Task 2: Computed answers for start/sit comparisons

**Files:**
- Create: `app/backend/services/startSitFallback.ts`
- Modify: `app/backend/routes.ts` (the analysis path's `answer(prompt)` call passes a fallback)
- Test: `tests/backend/startSitFallback.test.ts`

**Interfaces — Produces:**
- `startSitFallback(players: { name: string; position: string; projection: number | null; injury?: string | null }[], startCount: number): string`
  - Sorts by projection (nulls last); first line `"Start {A}"` (or `"Start {A} and {B}"` for startCount 2) `"— higher Sleeper projection this week ({x} vs {y} pts)."` with 2 decimals; one line per player `"• {name} ({pos}): {proj} pts projected"` + `", {injury}"` when set; when every projection is null: `"No projections for this week yet, so compare the stats below."`.
- The route gets projections from `getProjections(season, week)` (existing, `pts_ppr` via `projectionFor` with the league scoring when a team is set, else PPR), injuries from the existing injury index, and appends the existing comparison block text.

- [ ] Step 1: Tests: two RBs → "Start Zach Charbonnet — higher Sleeper projection this week (11.91 vs 9.40 pts)."; startCount 2 with three WRs names two; a null projection sorts last; all null → the "No projections" line; injury shown.
- [ ] Step 2: Run → fail. Step 3: implement + wire. Step 4: `npm test` passes.
- [ ] Step 5: With the backend built and started as `LLM_PROVIDER=none PORT=4100`, post every question in `scripts/ai-eval/cases.ts` with `localAi:false` and the snapshot team (live Sleeper data): every reply is non-empty and none contains "AI returned an error" or "Failed". Ledger the count.

### Task 3: App: talk to Ollama

**Files:**
- Create: `app/services/localAi.ts`, `app/services/llmOptions.ts`
- Modify: `app/backend/services/llm.ts` (import `LLM_OPTIONS` from the shared file), `app/services/FantasyChatbot.ts`
- Test: `tests/localAi.test.ts`

**Interfaces — Produces:**
- `app/services/llmOptions.ts`: `export const LLM_OPTIONS` (moved from llm.ts; llm.ts re-exports it).
- `localAi.ts`:
  - `type LocalAiSettings = { enabled: boolean; url: string; model: string }`; defaults `{ enabled: false, url: "http://localhost:11434", model: "mistral" }`; stored in AsyncStorage key `ffh_local_ai_v1`; `getLocalAiSettings()`, `saveLocalAiSettings(s)`.
  - `type LocalAiCheck = { ok: true; models: string[] } | { ok: false; reason: "not-running" | "blocked" | "no-model"; models?: string[] }`
  - `checkLocalAi(settings, fetchFn = fetch): Promise<LocalAiCheck>`: GET `{url}/api/tags` with a 4 s timeout. Network error → `not-running`; HTTP 403 → `blocked`; ok but no model name starting with `settings.model` → `no-model` (with the list).
    Note: a browser CORS block also surfaces as a network error; the screen's message for `not-running` covers both ("isn't running, or doesn't allow this site yet").
  - `streamLocalAi(prompt, settings, onText, fetchFn = fetch): Promise<string>`: POST `{url}/api/generate` `{model, prompt, stream:true, options: LLM_OPTIONS}`, parse NDJSON lines (`response` field, stop at `done`), call `onText(textSoFar)`; throws on HTTP error.
- `streamFantasyChatResponse(message, onText, week, team)` sends `localAi: settings.enabled`; on a JSON body with `mode === "prompt"` it calls `streamLocalAi`, showing `prefix + text`; if that throws with nothing streamed → returns `prefix + fallback + FALLBACK_NOTE` (same note text as the server); if it throws after some text → returns the text so far + FALLBACK_NOTE. Any other JSON keeps today's handling (`reply`).
- Cold start: a fetch that fails or returns 502/503 is retried once after 20 s; `onText("Waking up the server…")` is shown during the wait.

- [ ] Step 1: Tests with stub `fetchFn`: check returns each of the four outcomes; stream parses two NDJSON chunks split mid-line into "Hello world"; `mode:"prompt"` flow shows prefix first; local failure before any text → prefix + fallback + note; failure after "Hello" → "Hello" + note; old-style `{reply}` still returned; a 503 then a normal reply → one retry, `onText` saw "Waking up the server…" (inject the wait as a parameter so the test doesn't sleep 20 s).
- [ ] Step 2: Run → fail. Step 3: implement. Step 4: `npm test` passes.

### Task 4: Setup screen and chat status

**Files:**
- Create: `app/screens/LocalAiScreen.tsx`, `app/services/localAiSteps.ts` (the per-system steps as data)
- Modify: `app/AppNavigator.tsx` (route `LocalAi`, title "AI on your computer", Settings menu item "Use AI on your computer" above "Browser extension", add to `READING_SCREENS`), the chat screen header (status line)
- Test: `tests/localAiSteps.test.ts`

**Interfaces — Produces:**
- `LOCAL_AI_STEPS: Record<"mac" | "windows" | "linux", { title: string; command?: string }[]>`; every system includes the download link `https://ollama.com/download`, `ollama pull mistral`, and its own way of setting `OLLAMA_ORIGINS=https://nityagehlot.github.io` (Mac `launchctl setenv OLLAMA_ORIGINS "https://nityagehlot.github.io"` then quit and reopen Ollama; Windows: Settings › System › About › Advanced system settings › Environment Variables, new user variable, then restart Ollama; Linux `sudo systemctl edit ollama` with `Environment="OLLAMA_ORIGINS=https://nityagehlot.github.io"` then `sudo systemctl restart ollama`).
- `detectSystem(userAgent: string): "mac" | "windows" | "linux"` picks the default tab.
- Screen: what it is (free, private, runs on your computer; about 4.4 GB, 8 GB RAM), system tabs with copy buttons, the Chrome "allow local network devices" note, model picker (installed models from the check), "Test connection" with a message per `LocalAiCheck` outcome, the on/off toggle, and a note that phones and Safari get computed answers.
- Chat status line: "AI on your computer: connected (mistral)" (green) / "Computed answers · Set up AI" (link to the screen).

- [ ] Step 1: Tests: every system's steps contain the download URL, `ollama pull mistral` and the exact origin string, and none contains `OLLAMA_ORIGINS=*`; `detectSystem` for Mac, Windows and Linux user agents.
- [ ] Step 2: Run → fail. Step 3: implement. Step 4: `npm test`, typecheck pass.
- [ ] Step 5: Web build check (`npx expo export -p web`), then Playwright at 1440 and 430: the menu item opens the screen; with a local Ollama running (scratchpad install) and `OLLAMA_ORIGINS` set to the test origin, "Test connection" shows connected and a chat question streams a model answer; with Ollama stopped, it shows the not-running message and chat shows a computed answer. Screenshots to the user.

### Task 5: Hosting configs, wake-up ping and the owner's guide

**Files:**
- Create: `render.yaml`, `app/backend/Dockerfile`, `app/backend/.dockerignore`, `docs/hosting.md`
- Modify: `.github/workflows/deploy-pages.yml` (build env `EXPO_PUBLIC_API_URL: ${{ vars.API_URL }}`), `app/services/apiBaseUrl.ts` (export `wakeServer()`), `App.tsx` (call it once on start)
- Test: `tests/hostingConfig.test.ts`

**Interfaces — Produces:**
- `render.yaml`: one web service, `rootDir: app/backend`, `plan: free`, build `npm ci && npm run build`, start `npm start`, `healthCheckPath: /`, env `LLM_PROVIDER=none`, `NODE_VERSION=20`.
- Dockerfile: `node:20-slim`, `npm ci`, `npm run build`, `ENV LLM_PROVIDER=none PORT=7860`, `EXPOSE 7860`, `CMD ["npm","start"]` (7860 is Hugging Face's port).
- `wakeServer()`: when `getApiBaseUrl()` isn't the localhost default, fire-and-forget `GET {base}/`; never throws.
- `docs/hosting.md`: the owner's steps, in order: create a Render account with GitHub, **don't add a card; if it asks for one, stop and use the Hugging Face steps instead**; New › Blueprint › pick the repo (reads `render.yaml`); copy the `https://….onrender.com` URL; GitHub repo › Settings › Secrets and variables › Actions › Variables › `API_URL`; re-run "Deploy to GitHub Pages"; how to check it worked; Firebase stays on Spark; the Hugging Face Spaces backup steps (new Docker Space, push `app/backend`, URL `https://<user>-<space>.hf.space`).

- [ ] Step 1: Test: `render.yaml` parses (simple YAML read) with `plan: free` and `LLM_PROVIDER` = `none`, and contains no `ANTHROPIC` key; the Dockerfile sets `LLM_PROVIDER=none`; the workflow passes `vars.API_URL` as `EXPO_PUBLIC_API_URL`.
- [ ] Step 2: Run → fail. Step 3: implement. Step 4: `npm test` passes.
- [ ] Step 5: Docker isn't available here, so verify the production path instead: `npm run build` in `app/backend`, then `PORT=4100 LLM_PROVIDER=none npm start` answers `GET /` and `/live-matchup`; RSS stays under 400 MB after Task 2's case run (ledger the number).

### Task 6: Finish

- [ ] `npm test`, typecheck, Pages build; update `docs/ai-eval/comparison.md`'s project E recommendation to point at this setup.
- [ ] Final whole-branch review (fresh reviewer, with the Review Focus list), fix Critical/Important with tests.
- [ ] Report to the user, with the exact steps they need to do (account, `API_URL`), and push only when asked.
