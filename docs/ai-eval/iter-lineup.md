# AI answer test: iter-lineup

Model `ollama:mistral:latest`, 1 run(s) per question, temperature 0 where the model takes one. Saved league: scripts/ai-eval/snapshot/meta.json.

Checks: unknownPlayer, inventedNumber, contradictsPick, impossibleMove, missingInjury, answerFirst, length. ✓ pass, ✗ fail, ? worth a look, – not graded (no model answer). One mark per run.

| Question | Status | unknownPlayer | inventedNumber | contradictsPick | impossibleMove | missingInjury | answerFirst | length | Median time |
|---|---|---|---|---|---|---|---|---|---|
| lineup | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 67.0s |
| trade-ideas | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 35.7s |

## Totals

| Check | Pass | Fail | Worth a look |
|---|---|---|---|
| unknownPlayer | 2 | 0 | 0 |
| inventedNumber | 2 | 0 | 0 |
| contradictsPick | 2 | 0 | 0 |
| impossibleMove | 2 | 0 | 0 |
| missingInjury | 2 | 0 | 0 |
| answerFirst | 2 | 0 | 0 |
| length | 2 | 0 | 0 |

- Failed checks: **0** across 2 graded answers
- Model errors: 0; answers with no model call: 0
- Median time per model answer: 51.3s (slowest 67.0s)
