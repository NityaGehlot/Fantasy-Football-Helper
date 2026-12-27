# AI answer tests

A fixed set of 18 chat questions (`scripts/ai-eval/cases.ts`) asked against one saved Sleeper
league (`scripts/ai-eval/snapshot/`), so the answers from different prompts or models can be
compared fairly. Every answer is graded by plain code (`app/backend/eval/grade.ts`), not by
another AI. The checks are:

| Check | Fails when |
|---|---|
| unknownPlayer | the answer names a player who doesn't exist |
| inventedNumber | a decimal number in the answer isn't in the data the AI was given |
| contradictsPick | the answer goes against the app's computed pick (`?` when the AI made the pick itself) |
| impossibleMove | the answer moves a player into a slot his position can't play |
| missingInjury | an injured starter the question is about isn't mentioned |
| answerFirst | the first line warms up ("Great question!") instead of answering |
| length | the AI's own words run past 220 words |

## Run it

The league data is replayed from the saved tape, so no Sleeper calls are made, and the clock is
frozen to the moment it was recorded.

Local Mistral (needs Ollama running, with `ollama pull mistral` done):

```bash
npm run ai-eval -- --model ollama:mistral:latest --label my-run
```

Claude (needs a Claude API key on your own machine):

```bash
ANTHROPIC_API_KEY=your-key npm run ai-eval -- --model anthropic:claude-haiku-5-5 --runs 3 --label haiku
```

```bash
ANTHROPIC_API_KEY=your-key npm run ai-eval -- --model anthropic:claude-sonnet-5-6 --runs 3 --label sonnet
```

Each run writes `docs/ai-eval/<label>.md` (scores, time per answer, and cost for Claude) and
`<label>.replies.json` (every answer, to read side by side). `--only id1,id2` asks just a few
questions.

## Use Claude in the app

The backend uses local Mistral unless told otherwise. To use Claude, start it with:

```bash
cd app/backend && LLM_PROVIDER=anthropic ANTHROPIC_MODEL=claude-haiku-5-5 ANTHROPIC_API_KEY=your-key npm run dev
```

## Re-record the league

Only needed if the saved league stops being useful (for example, a new season):

```bash
npx ts-node --transpile-only scripts/ai-eval/record.ts
```

```bash
npx ts-node --transpile-only scripts/ai-eval/record.ts --check
```

The second command replays with the saved data only and checks every question builds the same
prompt as when it was recorded.
