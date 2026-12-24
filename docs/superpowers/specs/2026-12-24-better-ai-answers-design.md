# Better AI answers (project D): design

## Why

The Google Doc has this item not done: "Improve the prompts so that AI chatbot gives better
responses because some of the responses aren't that good." The Assistant tab should give
answers a manager would trust for their own team: right players, right numbers, the answer
first, short.

Today (`app/backend/routes.ts` `/fantasy-chat`, `services/intent.ts`, `services/advisor.ts`,
`services/advisorPrompts.ts`, `services/promptBuilder.ts`, `services/llm.ts`):
- A regex sorts each question into start/sit, waiver, trade, draft or general.
- The code works out the recommendation and its numbers. The model (Mistral 7B, run locally
  through Ollama) only writes it up.
- No one has measured answer quality. "Some answers aren't good" has never been pinned down.

Project E will host the app and move it to a hosted model. Prompt work tuned only for Mistral
might not carry over, so this project also compares models on the same questions. It produces
a recommendation for E; it does not switch the app's model.

## Goals

1. **A fixed set of test questions (15–20)** across the five kinds, including the ones the doc
   called out before:
   - "Ask the AI to explain these picks" (all slots in Sleeper order, injuries named);
   - start/sit with teammate injuries and defense strength;
   - an empty bench spot;
   - a trade for a player on another team;
   - a hand-built trade.

   They run on frozen league data (a saved snapshot of one Sleeper league's rosters, stats,
   projections and injuries), so every run sees the same facts.
2. **An automatic grader.** Each reply gets checked for:
   - players named who aren't in the data;
   - numbers quoted that the data doesn't contain;
   - a recommendation that contradicts the app's own computed answer;
   - impossible lineup moves (for example a QB into an RB slot);
   - injured or out players that the data flags but the reply leaves out;
   - not leading with the answer;
   - length over a set limit.

   A run prints a score per question and per check, and saves the replies so a person can
   read them side by side.
3. **Better question sorting.**
   - Today any message containing "or" is treated as start/sit, and "add" or "play" pull in
     unrelated questions.
   - Fix the patterns so each test question lands in its intended kind.
   - Add a test per test question.
4. **Rewritten prompts for each kind:**
   - answer first, in one line;
   - two or three short reasons using only the supplied numbers;
   - a one-line "watch out" only when there's a real risk (injury, tough matchup, bye);
   - no repeated sections;
   - the shared rules block shrinks to what the model needs.

   Success: the grader's failure count drops clearly from the baseline on the same model, and
   no question gets worse.
5. **A model comparison.** The same questions run through:
   - Mistral 7B (today's model);
   - a small, cheap hosted model;
   - one stronger hosted model.

   The report gives grader scores, time per answer and cost per 1,000 questions, ending with a
   recommendation for project E. `services/llm.ts` gains a provider setting
   (`LLM_PROVIDER=ollama|anthropic`, default `ollama`) so the comparison uses the app's real
   path. That is also the switch E will flip.

## Non-goals

- Hosting, accounts and paying for the AI (project E).
- Changing which model the live app uses.
- New Assistant features or screen changes.
- Changing how the code computes recommendations. If the grader shows a wrong computed
  answer, it's logged as a finding, not fixed here.

## Anti-goals (a failure even if the scores go up)

- Replies that override or contradict the app's computed recommendation.
- Made-up stats, injuries or news.
- Answers that get noticeably slower on today's model.
- Prompts that only work on one model. The final prompts must pass on Mistral and on the
  recommended hosted model.

## Constraints

- **Running Mistral here** needs Ollama installed and the model downloaded. The download site
  isn't allowed by this environment yet, so ask to allow it when that step comes.
  - It runs on 4 CPUs, which is slow (tens of seconds per answer), so a full run takes a while.
- **Hosted models** need an API key, asked for through the secure credential form when that
  step comes. The key is never put in the repo.
  - The hosted runs cost a few cents in total.
- **Frozen data:** the snapshot comes from a public Sleeper league. The user's own league ID
  isn't known. Saved files hold only what the app already shows (rosters, stats, projections),
  and no account data.
- **Existing checks:** the current tests (263), typecheck and the Pages build must keep passing.

## Approaches considered

1. **Prompt tweaks by eye:** edit the prompts, try a few questions, judge by reading. Cheap,
   but there's no way to tell better from different, and the work is redone when the model
   changes. Rejected.
2. **Test set + automatic grader + model comparison (picked).** The user approved this
   design in chat. Every change is measured on the same questions and data, and the same
   harness picks E's model.
3. **Switch straight to a hosted model and skip prompt work.** It would likely help most on
   its own, but it pulls E's hosting and paying decision forward without evidence, and weak
   prompts stay weak. Rejected; the comparison gives E that evidence instead.

## Left to the builder

- The snapshot format and how replay hooks into the Sleeper and stats loaders.
- Which hosted models to compare (one small, one stronger, from current model lists).
- The exact grader thresholds (length limit, what counts as "a number from the data").
- Where the harness lives (a `scripts/ai-eval/` folder is suggested) and the report format
  (Markdown in the repo under `docs/ai-eval/`).

## Calls made after the builder check

These are the implementer's calls (marked so they can be checked), not decisions the user made:

1. **Questions where the model picks** (start/sit naming players or a position goes through
   `buildAnalysisPrompt`, and the model writes the `VERDICT`). The grader checks:
   - the verdict names one of the asked-about players;
   - if it picks the player with the lower projection, it's flagged for a person to read, not
     auto-failed.

   No new recommendation code is added to the app. The `▶ VERDICT: START X over Y` line is kept
   exactly, because the AI track record (`aiRecord.ts` `parseVerdict`) reads it.
2. **Repeatability:** eval runs use temperature 0. The app keeps 0.3, so the eval passes the
   temperature through the existing `generateWithLLM(prompt, temperature)`. To check the result
   isn't noise:
   - the baseline and final runs on the two finalist models run each question 3 times;
   - "no question gets worse" means its pass count over those 3 runs doesn't drop;
   - prompt iterations in between run once.
3. **The grader is pure code**, with no model acting as judge. That keeps it free, and it
   can't favour one model in the comparison. "Leads with the answer" is checked as: the first
   line names the recommended player, trade or pick. Replies are saved so a person can read
   what the checks can't judge.
4. **What gets graded:** the full reply the user sees, so the computed text shown before the
   model's words counts. The model isn't asked to repeat the lineup listing.
5. **Snapshot week:** a public league snapshot taken now is past most trade deadlines, so
   trade questions would get the canned "trades are closed" reply. The snapshot's league
   settings record no trade deadline, a real Sleeper option, so trade questions reach the
   model. All other data stays as captured.
