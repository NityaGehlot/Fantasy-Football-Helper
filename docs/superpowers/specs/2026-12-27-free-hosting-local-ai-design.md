# Project E: free hosted backend + AI on the user's own computer

## Goal

The hosted site (GitHub Pages) gets the full app: live scoreboard, league activity, waiver and
trade tools, lineup check and the chat. The owner pays nothing, whoever uses it and however much.
AI write-ups come from a free model the user runs on their own computer (Ollama); without it the
chat still answers with the app's computed advice.

## Hard rule: no money

- No payment method on any account (host, Firebase, GitHub). A free tier that runs out must
  pause or slow down, never bill.
- The server never calls a paid AI. Hosted mode sets `LLM_PROVIDER=none`; no Claude key is set.
- Firebase stays on the Spark plan.

## Hosting

- **Primary host: Render free web service** (512 MB RAM, 0.1 CPU, sleeps after 15 min idle,
  ~1 min to wake, 750 h/month, 5 GB/month bandwidth; without a card on file it suspends instead
  of billing). Measured: the backend peaks around 280 MB with live scoreboard, weekly stats and a
  chat question loaded.
- Sources disagree on whether Render's sign-up asks for a card. If it does, don't enter one:
  use the **backup host, Hugging Face Spaces (Docker, free CPU)**, which needs no card.
- The repo carries both configs: `render.yaml` and a `Dockerfile` for the backend. The server
  listens on `process.env.PORT` (default 4000).
- The owner creates the host account and connects the repo (Claude can't sign up). A step-by-step
  guide in the repo covers it, then the server's URL goes into a GitHub repository variable
  `API_URL`, which the Pages build passes as `EXPO_PUBLIC_API_URL`.
- Cold starts: the app pings the server when it opens so it's usually awake by the time it's
  needed. The browser live-scoreboard fallback (shipped) covers the wait. Other calls show
  "Waking up the server…" instead of an error while it starts.

## AI on the user's computer

- **How a chat question works in hosted mode:**
  1. The app tells the server whether a local AI is connected (`localAi: true|false`).
  2. With a local AI, the server does everything but the model call and returns
     `{ mode: "prompt", prompt, prefix, fallback }`. The browser sends `prompt` to Ollama at
     `http://localhost:11434/api/generate` (streaming) and shows `prefix + model text`. If Ollama
     fails mid-way, it shows `prefix + fallback` with the existing fallback note.
  3. Without one, the server answers with `prefix + fallback` and one line pointing to the setup
     page. Quick replies (no team set, trade deadline passed, ...) are unchanged.
- **Every chat path needs a computed answer** for the no-AI case. Today two don't:
  - two-player / position start/sit comparisons: the player(s) with the higher Sleeper projection
    this week, each with projection and injury, then the existing comparison stats;
  - general questions: a short note that this question needs the AI, plus the setup link and 3
    example questions that work without it.
- App help (`/app-help`) in hosted mode returns `{ reply: null }`; the app already shows the
  guide text then.
- Model settings sent to Ollama match the backend's (`LLM_OPTIONS`: temperature 0.3,
  num_ctx 6144, num_predict 800). Default model `mistral` (the one tested in project D); the user
  can pick another installed model.
- **Setup page** "Use AI on your computer" (Settings menu, and linked from the chat):
  - download link to ollama.com/download (Mac, Windows, Linux);
  - `ollama pull mistral` (about 4.4 GB; a computer with 8 GB RAM or more);
  - allow the site, per system, with `OLLAMA_ORIGINS=https://nityagehlot.github.io` (not `*`:
    a wildcard lets any website use the model), then restart Ollama;
  - Chrome may ask to allow access to devices on the local network: choose Allow;
  - "Test connection" button: reachable? model installed? Clear message for each failure
    (not running / site not allowed / model missing);
  - a toggle to turn local AI off.
- Chat shows a small status: "Local AI connected (mistral)" or "Computed answers · Set up AI".
- Not supported: phones and Safari (Ollama doesn't run on phones; Safari blocks an HTTPS page
  from calling `http://localhost`). They get computed answers; the setup page says so.

## Out of scope

- Browser-only AI (WebLLM), paid models, accounts or quotas.
- Moving prompt building into the browser.

## Done when

- `npm test`, typecheck and the Pages build pass; the backend starts with `PORT` set and
  `LLM_PROVIDER=none` and makes no model call.
- On a local run that mimics hosting (no AI on the server): chat answers come from a local
  Ollama when connected, and every case in `scripts/ai-eval/cases.ts` gets a non-error computed
  answer when not.
- The hosting guide is in the repo, and after the owner follows it the hosted site's Fantasy tab
  shows league activity and the server-built live scoreboard.
