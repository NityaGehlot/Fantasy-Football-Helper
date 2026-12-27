# Better AI Answers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Measure the Assistant's answers on fixed questions and data, fix question sorting and
prompts until the measured failures drop, and compare Mistral with two hosted models for project E.

**Architecture:**
- An eval harness in `scripts/ai-eval/` replays a recorded Sleeper league through the backend's
  real `/fantasy-chat` route, sends every outbound `node-fetch` call except model calls to a saved
  tape, and grades each full reply with pure-code checks in `app/backend/eval/grade.ts`.
- `services/llm.ts` gains a provider switch (Ollama or Anthropic) and an env temperature override.
- Prompt and intent changes stay in the existing files.

**Tech Stack:** TypeScript, node:test via ts-node, Express router, node-fetch, Ollama, Anthropic
Messages API (raw HTTPS, no SDK).

**Spec:** `docs/superpowers/specs/2026-12-24-better-ai-answers-design.md`

## Global Constraints

- `LLM_PROVIDER=ollama|anthropic`, default `ollama`. The live app's behaviour is unchanged when
  unset.
- The app's default temperature stays 0.3. Eval runs use 0, through `LLM_TEMPERATURE=0`.
  - Ruling against the spec's "pass through `generateWithLLM(prompt, temperature)`": an env
    override reaches every call path without threading a parameter through `routes.ts`.
- Keep `▶ VERDICT: START X over Y` exactly, because `aiRecord.ts` `parseVerdict` reads it.
- The grader is pure code, with no model judging. It grades the full reply the user sees,
  including the computed prefix.
- The snapshot's league settings record no trade deadline (`trade_deadline: 99`). Everything
  else stays as captured.
- No API keys in the repo.
  - The Anthropic key comes through the environment's credential form.
  - The proxy injects it, so the code sends a dummy `x-api-key` when `ANTHROPIC_API_KEY` is unset.
- Hosted models compared: `claude-haiku-5-5` (small) and `claude-sonnet-5-6` (stronger).
- Repeats:
  - the baseline and final runs on the two finalists use 3 runs per question;
  - prompt iterations use 1.
  - "Worse" means the pass count over 3 runs drops.
- Success: total grader failures on Mistral drop clearly from the baseline, and no question gets
  worse. The final prompts must pass on Mistral and on the recommended hosted model.
- Existing checks must stay green: `npm test`, `npm run typecheck`, and the Pages build.

## Review Focus

1. **A reply with no first line**, or one that opens with a heading or divider (`▶`, `────`):
   "leads with the answer" checks the first line that has content, skipping dividers and the
   computed prefix. Owner: Task 3.
2. **Player names in different forms** ("A.J. Brown" / "AJ Brown", "Kenneth Walker III",
   "D/ST" vs "DEF"): the name check normalises before flagging. Owner: Task 3.
3. **Numbers that are legitimately new:** week numbers, rounded values ("about 15"), and counts
   ("2 swaps") must not count as invented. Owner: Task 3.
4. **A hosted-model error** (rate limit, 529 overloaded, a timeout): the route falls back to the
   computed answer like an Ollama failure does, and the eval records it as `error`, not as a
   graded reply. Owner: Task 1.
5. **A question changes intent after the regex fix** and lands on a path that returns a canned
   reply with no model call: the eval marks it `no-model` so a sorting regression can't pass as a
   perfect score. Owner: Task 4.

---

### Task 1: Model provider switch + temperature override

**Files:** Modify `app/backend/services/llm.ts`. Test `tests/backend/llm.test.ts`.

**Interfaces — Produces:**
- `llmConfig(env = process.env): { provider: 'ollama' | 'anthropic'; model: string; temperature: number }`
  - Ollama model defaults to `OLLAMA_MODEL` or `mistral:latest`.
  - Anthropic model defaults to `ANTHROPIC_MODEL` or `claude-haiku-5-5`.
  - `LLM_TEMPERATURE` overrides 0.3 when it parses as a number from 0 to 1.
- `anthropicRequest(prompt: string, cfg, stream: boolean): { url: string; init: { method: 'POST'; headers: Record<string,string>; body: string } }`
  - Uses `https://api.anthropic.com/v1/messages`, `anthropic-version: 2023-06-01`,
    `max_tokens: 800`, and the prompt as one user message.
- `parseAnthropicEvents(chunk: string): string[]`: text deltas from SSE `content_block_delta`
  lines.
- `generateWithLLM` and `streamWithLLM` keep their signatures and pick the provider from
  `llmConfig()`.

- [ ] Step 1: Read the claude-api skill for the current Messages API request and streaming
  format. Write tests:
  - `llmConfig({})` → ollama, `mistral:latest`, 0.3.
  - `llmConfig({LLM_PROVIDER:'anthropic'})` → model `claude-haiku-5-5`.
  - `LLM_TEMPERATURE: '0'` → 0; `'abc'` → 0.3.
  - `anthropicRequest` body parses to `{model, max_tokens: 800, temperature, messages:[{role:'user',content:prompt}], stream}`.
  - Headers include `anthropic-version` and `content-type`.
  - `parseAnthropicEvents` on a two-delta SSE sample returns both texts and ignores `ping` and
    `message_stop`.
- [ ] Steps 2–4: Confirm the tests fail, implement, confirm they pass. A non-OK status throws
  `LLM error {status}`, which the route already catches and falls back on (Review Focus 4).
- [ ] Step 5: `npm test`, typecheck.

### Task 2: Saved league snapshot and replay

**Files:**
- Create:
  - `scripts/ai-eval/tape.ts`
  - `scripts/ai-eval/record.ts`
  - `scripts/ai-eval/teamPayload.ts`
  - `scripts/ai-eval/snapshot/` (tape JSON + `meta.json`)
- Test `tests/aiEval/tape.test.ts`.

**Interfaces — Produces:**
- `installTape(mode: 'record' | 'replay', file: string): { save(): void }`
  - Replaces the exported function of `node-fetch` in the require cache, before backend modules
    load.
  - Keys are `METHOD url`. Model hosts (`127.0.0.1:11434`, `api.anthropic.com`) always pass
    through.
  - In replay, a missing key throws `Tape miss: {key}`.
  - Responses are stored as `{status, body}` text and returned with `ok`, `status`, `json()` and
    `text()`.
- `meta.json`: `{ leagueId, rosterId, ownerId, recordedAt, nflState }`.
  - Replay pins `Date.now` to `recordedAt` so the week and the kickoffs match.
- `buildTeamPayload(leagueId: string, rosterId: number): Promise<MyTeamPayload>`: the same shape
  the app sends (`routes.ts` `MyTeamPayload`), built from Sleeper rosters, users and players.

- [ ] Step 1: Tests:
  - record then replay with a stub fetch returns the same body;
  - a miss throws `Tape miss: GET https://x`;
  - model-host URLs are never taped.
- [ ] Steps 2–4: Confirm they fail, implement, confirm they pass.
- [ ] Step 5: Find a public 10–12 team PPR league for this season. Look up usernames through
  `/v1/user/{name}` and `/v1/user/{id}/leagues/nfl/2026`.
  - If none turns up after a handful of tries, stop and ask the user for a league ID they're
    happy to have saved in the repo.
- [ ] Step 6: `record.ts` runs every test question once through the route with the tape in
  record mode and the model stubbed.
  - Set `trade_deadline: 99` in the taped league response.
  - Check that a replay with no network reproduces the same prompts.

### Task 3: Grader

**Files:** Create `app/backend/eval/grade.ts`. Test `tests/aiEval/grade.test.ts`.

**Interfaces — Produces:**
- `type EvalCase = { id: string; kind: ChatIntent; question: string; expected: { pick?: string; mustMention?: string[]; impossible?: string[] } }`
- `type GradeInput = { reply: string; prefix: string; dataText: string; roster: string[]; allNames: string[]; injured: string[] }`
- `grade(c: EvalCase, g: GradeInput): { checks: Record<CheckName, 'pass' | 'fail' | 'flag'>; notes: string[] }`
- `CheckName`:
  - `unknownPlayer`
  - `inventedNumber`
  - `contradictsPick`
  - `impossibleMove`
  - `missingInjury`
  - `answerFirst`
  - `length` (model text over 220 words fails)

**Rules:**
- **Names:** lowercase, strip `.` `'` and suffixes Jr/Sr/II/III/IV, map `D/ST`→`DEF`; any
  capitalised two-word name that matches no player is unknown (Review Focus 2).
- **Numbers:** decimals with 1–2 places must appear in `dataText`. Integers ≤ 20, week numbers
  and `about N` are allowed (Review Focus 3).
- **First line:** the first line that has content after the prefix, skipping lines made only of
  `▶`, `─` or `=` (Review Focus 1).
- **Picks:** on the paths where the model picks, a pick of the player with the lower projection
  is `flag`, not `fail`.

- [ ] Step 1: Tests, one per check, each pass and fail, with these cases:
  - "A.J. Brown" in the data and "AJ Brown" in the reply passes;
  - an invented "18.37" fails;
  - "about 15" passes;
  - a reply opening with `▶ VERDICT: START X over Y` passes `answerFirst` when X is the expected
    pick;
  - "Move Josh Allen to RB" fails `impossibleMove`;
  - an injured starter in `injured` that neither the prefix nor the reply mentions fails
    `missingInjury`.
- [ ] Steps 2–4: Confirm they fail, implement, confirm they pass.

### Task 4: Test questions + runner + baseline

**Files:**
- Create:
  - `scripts/ai-eval/cases.ts` (15–20 `EvalCase`s)
  - `scripts/ai-eval/run.ts`
  - `docs/ai-eval/` reports
- Test: `tests/aiEval/cases.test.ts`.

**Interfaces — Produces:**
- `npm run ai-eval -- --model ollama:mistral:latest|anthropic:claude-haiku-5-5|… --runs N --label NAME`
  - Writes `docs/ai-eval/NAME.md` (score table per question and check, totals, time per answer,
    errors) and `docs/ai-eval/NAME.replies.json`.
  - Statuses: `ok`, `error` (model failed), and `no-model` (canned reply, or no model call made;
    Review Focus 5).

**Cases** cover all five kinds:
- whole-lineup "Who should I start this week?" (the "explain these picks" button);
- two-player start/sit with a teammate injury;
- a position question;
- an empty bench spot;
- waiver pickup;
- drop-for-target;
- trade ideas;
- trade for a player on another team;
- a hand-built trade evaluation;
- draft;
- two general questions;
- three phrasing traps for sorting: "Should I play X or Y", "Who can I add at TE", "Is Bijan
  or Gibbs the better long-term hold".

- [ ] Step 1: `cases.test.ts` checks that `detectIntent(c.question) === c.kind` for every case.
  This shows today's sorting failures, which Task 5 fixes.
- [ ] Step 2: Install Ollama from its GitHub release and pull `mistral` (ask to allow the
  download host when blocked).
  - Run the baseline: `--model ollama:mistral:latest --runs 3 --label baseline-mistral`.
  - Ledger the totals.

### Task 5: Question sorting

**Files:** Modify `app/backend/services/intent.ts`. Test: `tests/aiEval/cases.test.ts`, plus new
cases in the existing intent tests if any.

- [ ] Fix the patterns:
  - `or` alone isn't start/sit; it counts only with two player names or "start/sit/play";
  - "add" counts as waiver only with a player or position word;
  - "long-term", "dynasty" and "hold" go to general.
- Confirm the cases test fails, then passes. Run `npm test`.

### Task 6: Prompt rewrite

**Files:** Modify `app/backend/services/advisorPrompts.ts`, `app/backend/services/promptBuilder.ts`.
Test: the existing prompt tests, plus `tests/aiEval/promptShape.test.ts`.

- [ ] Tests: each builder's format section, for lineup, pickup, drop, open spot, trade ideas,
  trade evaluation, draft, general and analysis:
  - asks for the answer in the first line;
  - asks for at most 3 reasons;
  - includes the `watch out` rule;
  - no longer contains the `▶`/divider section scaffolding;
  - the analysis format still contains `▶ VERDICT: START`;
  - `buildAdvisorInstructions()` is under 900 characters.
- [ ] Implement, then iterate with single runs on Mistral (`--runs 1`) until the failures drop.
  Ledger each iteration's totals.
- [ ] Final: `--runs 3 --label final-mistral`. No case's pass count drops versus the baseline,
  and the median seconds per answer is no more than 20% above the baseline (anti-goal: no slower).

### Task 7: Model comparison + report

- [ ] Ask for the Anthropic API key through the credential form.
- [ ] Run `--runs 1` for `anthropic:claude-haiku-5-5` and `anthropic:claude-sonnet-5-6`, then
  `--runs 3` for the better hosted model.
- [ ] Write `docs/ai-eval/comparison.md`:
  - score totals per model;
  - median seconds per answer;
  - cost per 1,000 questions, from the logged token counts and current prices;
  - three side-by-side example replies;
  - a recommendation for project E.
- [ ] `npm test`, typecheck, the Pages build, the final whole-branch review, and the push to
  `main` only when the user asks.
