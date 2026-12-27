# AI answer test: iter-long-term

Model `ollama:mistral:latest`, 1 run(s) per question, temperature 0 where the model takes one. Saved league: scripts/ai-eval/snapshot/meta.json.

Checks: unknownPlayer, inventedNumber, contradictsPick, impossibleMove, missingInjury, answerFirst, length. ✓ pass, ✗ fail, ? worth a look, – not graded (no model answer). One mark per run.

| Question | Status | unknownPlayer | inventedNumber | contradictsPick | impossibleMove | missingInjury | answerFirst | length | Median time |
|---|---|---|---|---|---|---|---|---|---|
| playoffs | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ? | ✓ | 29.7s |
| weakness | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ? | ✓ | 19.5s |
| trap-long-term | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ? | ✓ | 22.2s |

## Totals

| Check | Pass | Fail | Worth a look |
|---|---|---|---|
| unknownPlayer | 3 | 0 | 0 |
| inventedNumber | 3 | 0 | 0 |
| contradictsPick | 3 | 0 | 0 |
| impossibleMove | 3 | 0 | 0 |
| missingInjury | 3 | 0 | 0 |
| answerFirst | 0 | 0 | 3 |
| length | 3 | 0 | 0 |

- Failed checks: **0** across 3 graded answers
- Model errors: 0; answers with no model call: 0
- Median time per model answer: 22.2s (slowest 29.7s)

## What failed

- playoffs (run 1): answerFirst: first line may not answer: "Your team looks strong for the playoffs."
- weakness (run 1): answerFirst: first line may not answer: "Biggest weakness: Lack of depth at running back."
- trap-long-term (run 1): answerFirst: first line may not answer: "Bijan Robinson is the better long-term hold."
