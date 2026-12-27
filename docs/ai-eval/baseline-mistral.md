# AI answer test: baseline-mistral

Model `ollama:mistral:latest`, 1 run(s) per question, temperature 0 where the model takes one. Saved league: scripts/ai-eval/snapshot/meta.json.

Checks: unknownPlayer, inventedNumber, contradictsPick, impossibleMove, missingInjury, answerFirst, length. ✓ pass, ✗ fail, ? worth a look, – not graded (no model answer). One mark per run.

| Question | Status | unknownPlayer | inventedNumber | contradictsPick | impossibleMove | missingInjury | answerFirst | length | Median time |
|---|---|---|---|---|---|---|---|---|---|
| lineup | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ? | ✓ | 290.2s |
| two-player-injury | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 166.1s |
| position | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 146.9s |
| two-wr | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 91.6s |
| open-spot | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ? | ✗ | 303.3s |
| pickups | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ? | ✗ | 228.3s |
| drop-for-target | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 152.5s |
| trade-ideas | ok | ✓ | ✗ | ✓ | ✓ | ✓ | ? | ✓ | 238.3s |
| trade-for-player | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 121.1s |
| hand-built-trade | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 220.8s |
| one-for-one | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 109.0s |
| draft | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ? | ✓ | 108.9s |
| playoffs | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ? | ✓ | 100.5s |
| weakness | ok | ✓ | ✗ | ✓ | ✓ | ✓ | ? | ✓ | 60.4s |
| injury-news | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ | 175.9s |
| trap-play-or | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 151.1s |
| trap-add-te | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ? | ✗ | 240.0s |
| trap-long-term | ok | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | 167.7s |

## Totals

| Check | Pass | Fail | Worth a look |
|---|---|---|---|
| unknownPlayer | 18 | 0 | 0 |
| inventedNumber | 16 | 2 | 0 |
| contradictsPick | 18 | 0 | 0 |
| impossibleMove | 18 | 0 | 0 |
| missingInjury | 18 | 0 | 0 |
| answerFirst | 10 | 0 | 8 |
| length | 14 | 4 | 0 |

- Failed checks: **6** across 18 graded answers
- Model errors: 0; answers with no model call: 0
- Median time per model answer: 159.3s (slowest 303.3s)

## What failed

- lineup (run 1): answerFirst: first line may not answer: "▶ WHY THESE STARTERS"
- open-spot (run 1): answerFirst: first line may not answer: "▶ TOP PICKUPS"; length: 347 words (limit 220)
- pickups (run 1): answerFirst: first line may not answer: "▶ TOP PICKUPS"; length: 300 words (limit 220)
- trade-ideas (run 1): inventedNumber: number 8.1 is not in the data; answerFirst: first line may not answer: "▶ BEST TRADE TARGETS"
- draft (run 1): answerFirst: first line may not answer: "▶ TOP PICK"
- playoffs (run 1): answerFirst: first line may not answer: "▶ Team Analysis for Playoffs:"
- weakness (run 1): inventedNumber: number 11.38 is not in the data; inventedNumber: number 13.4 is not in the data; answerFirst: first line may not answer: "Your team has a strong core of high-scoring players, but the"
- injury-news (run 1): length: 221 words (limit 220)
- trap-add-te (run 1): answerFirst: first line may not answer: "▶ TOP PICKUPS"; length: 281 words (limit 220)
