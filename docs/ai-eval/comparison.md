# Project D: AI answer comparison

The same 18 questions, asked against one saved Sleeper league ("Guys who watch football", week 16,
roster 4), graded by code (see [README](README.md)). Mistral runs locally through Ollama on a
4-CPU machine, once per question.

## Mistral: before and after the prompt rewrite

| | Before ([baseline](baseline-mistral.md)) | After ([final](final-mistral.md) + fixes) |
|---|---|---|
| Failed checks (18 answers × 7 checks) | 6 | 2 |
| "Worth a look" first lines | 8 | 2 |
| Median time per answer | 159.3 s | 69.9 s |
| Slowest answer | 303.3 s | 216.2 s (lineup; 67.0 s after the fix below) |
| Typical answer length (AI's own words) | ~200 words | ~70–110 words |

What still fails after the rewrite: two invented decimal numbers (`pickups`: 8.93, `trap-add-te`: 0.65),
which come from Mistral doing its own arithmetic.

Fixes made after the final run (each re-checked with `--only`):
- **lineup** ran long (261 words) because the AI re-listed every slot the app already shows.
  The lineup prompt now says not to; rerun: 0 failed checks, 67 s ([iter-lineup](iter-lineup.md)).
- **trap-long-term** ("Is Bijan or Gibbs the better long-term hold?") was sorted correctly as a
  general question but still answered with this week's "START" verdict, because any general
  question that named players fell into the start/sit code. It now goes to the advisor, which
  also gets the named players' real position, team, points and rank. Before that second part,
  Mistral called Bijan a WR on the "Austin Rams"; now its facts are right, though its reasoning
  is still weak ("#15 vs #1" read as higher) ([iter-long-term](iter-long-term.md)).

### Three answers, before and after

**"Kyren Williams or Zach Charbonnet?" (teammate injury)**
- Before (198 words): a verdict, then a divider and a "HEAD TO HEAD" block of stat lists.
- After (76 words): `▶ VERDICT: START ZACH CHARBONNET over KYREN WILLIAMS — Confidence 7/10`,
  four one-line reasons, and `Watch out: Charbonnet is questionable with a knee injury.`

**"What's my team's biggest weakness?"**
- Before (103 words): opened with "Your team has a strong core…", and quoted an average (13.4)
  that wasn't in the data.
- After (68 words): `Biggest weakness: Lack of depth at running back.`, three reasons, one watch-out.

**"Is Bijan Robinson or Jahmyr Gibbs the better long-term hold?"**
- Before (198 words): a this-week START verdict with a stat block (wrong kind of answer).
- After: answers the long-term question first, using real ranks and points.

## Claude models: not run here

This session couldn't hold a Claude API key, so Haiku 5.5 and Sonnet 5.6 have no scores yet. The
runner, pricing and fallbacks are ready; run on your own machine with a key:

```bash
ANTHROPIC_API_KEY=your-key npm run ai-eval -- --model anthropic:claude-haiku-5-5 --runs 1 --label haiku
```

```bash
ANTHROPIC_API_KEY=your-key npm run ai-eval -- --model anthropic:claude-sonnet-5-6 --runs 1 --label sonnet
```

Then `--runs 3` for whichever scores better. Each report includes real token counts and cost.

### Estimated cost per 1,000 questions

From the saved prompts (median ~7,500 characters, about 2,100 tokens with instructions) and
answers of about 130 words plus low-effort thinking (~500 output tokens). Prices from the Claude
API price list; the eval reports replace these estimates with logged token counts.

| Model | Input $/1M | Output $/1M | Est. per question | Est. per 1,000 questions |
|---|---|---|---|---|
| Mistral (local) | – | – | $0 (your machine) | $0, ~70 s each on 4 CPUs |
| Claude Haiku 5.5 | $0.10 | $0.50 | ~$0.0005 | **~$0.46** |
| Claude Sonnet 5.6 | $2.00 | $10.00 | ~$0.009 | **~$9.20** |

## Recommendation for project E (hosting online)

- **Default to Claude Haiku 5.5** for the hosted app. At about half a dollar per 1,000
  questions it's cheap enough to offer freely, it answers in seconds instead of a minute or more,
  and a hosted server can't run Mistral without a GPU machine. Confirm with the Haiku eval run first.
- **Keep Sonnet 5.6 as an option** for trade and lineup explanations if the Haiku run shows weak
  reasoning there (like Mistral's ranking mix-up); it costs about 20× more.
- **Keep Mistral for local, free development**; the prompts now work well on it too.
- The app already falls back to its own computed answer if the model fails or refuses, so a
  model outage never leaves a question unanswered.
