# AI answer test: final-mistral

Model `ollama:mistral:latest`, 1 run(s) per question, temperature 0 where the model takes one. Saved league: scripts/ai-eval/snapshot/meta.json.

Checks: unknownPlayer, inventedNumber, contradictsPick, impossibleMove, missingInjury, answerFirst, length. ✓ pass, ✗ fail, ? worth a look, – not graded (no model answer). One mark per run.

| Question | Status | unknownPlayer | inventedNumber | contradictsPick | impossibleMove | missingInjury | answerFirst | length | Median time |
|---|---|---|---|---|---|---|---|---|---|
| lineup | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ | 216.2s |
| two-player-injury | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 73.4s |
| position | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 103.0s |
| two-wr | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 73.9s |
| open-spot | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 133.3s |
| pickups | ok | ✓ | ✗ | ✓ | ✓ | ✓ | ✓ | ✓ | 116.6s |
| drop-for-target | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 72.1s |
| trade-ideas | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ | 145.4s |
| trade-for-player | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 34.3s |
| hand-built-trade | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 46.1s |
| one-for-one | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 21.5s |
| draft | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 33.8s |
| playoffs | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ? | ✓ | 30.0s |
| weakness | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ? | ✓ | 18.4s |
| injury-news | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 26.8s |
| trap-play-or | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 67.8s |
| trap-add-te | ok | ✓ | ✗ | ✓ | ✓ | ✓ | ✓ | ✓ | 28.7s |
| trap-long-term | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 81.4s |

## Totals

| Check | Pass | Fail | Worth a look |
|---|---|---|---|
| unknownPlayer | 18 | 0 | 0 |
| inventedNumber | 16 | 2 | 0 |
| contradictsPick | 18 | 0 | 0 |
| impossibleMove | 18 | 0 | 0 |
| missingInjury | 18 | 0 | 0 |
| answerFirst | 16 | 0 | 2 |
| length | 16 | 2 | 0 |

- Failed checks: **4** across 18 graded answers
- Model errors: 0; answers with no model call: 0
- Median time per model answer: 69.9s (slowest 216.2s)

## What failed

- lineup (run 1): length: 261 words (limit 220)
- pickups (run 1): inventedNumber: number 8.93 is not in the data
- trade-ideas (run 1): length: 231 words (limit 220)
- playoffs (run 1): answerFirst: first line may not answer: "Your team looks strong for the playoffs."
- weakness (run 1): answerFirst: first line may not answer: "Biggest weakness: Lack of depth at running back."
- trap-add-te (run 1): inventedNumber: number 0.65 is not in the data
