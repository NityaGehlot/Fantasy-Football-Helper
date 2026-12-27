// app/backend/services/intent.ts
// Decide what kind of question the user is asking so the right data and prompt are used.

export type ChatIntent = "trade" | "waiver" | "draft" | "start_sit" | "general";

const POSITION_WORD = "(qb|rb|wr|te|k|def|dst|d\\/st|kicker|defense|quarterback|running back|receiver|tight end|flex)s?";

const LONG_TERM = /\blong[- ]term\b|\bdynasty\b|\brest of (the )?season\b|\bhold or sell\b|\bsell or hold\b/;

const PATTERNS: [ChatIntent, RegExp][] = [
  ["trade", /\btrad(e|es|ing|ed)\b|\bdeal for\b|\bsell high\b|\bbuy low\b|\boffer\b|\b(send|give|swap)\b.+\bfor\b/],
  // Long-term value questions ("dynasty", "long-term hold", "hold or sell") are general advice,
  // even with "or" (a trade word above still wins). A bare "hold" or "keeper" isn't enough:
  // "start him or hold him on the bench" and "drop X or hold him" stay start/sit and waiver.
  ["general", LONG_TERM],
  [
    "waiver",
    new RegExp(
      `\\bdrop\\b|\\bpick ?up\\b|\\bwaivers?\\b|\\bfree agents?\\b|\\bstream(ing|er)?\\b|\\bclaim\\b|\\bfaab\\b|\\badd\\b\\s+(at\\s+|a\\s+|an\\s+|another\\s+)?${POSITION_WORD}\\b|\\badd\\s+(at|a|an)\\b`
    ),
  ],
  ["draft", /\bdraft(ing|ed)?\b|\bpick (at|with)\b|\bround \d|\bmock\b|\badp\b|\bsleepers?\b/],
  [
    "start_sit",
    /\bstart\b|\bsit\b|\bbench\b|\blineup\b|\bflex\b|\bwho should i (use|go with|play)\b|\bshould i play\b|\bplay\b.+\bor\b|\bwho (do|should) i play\b/,
  ],
];

// "Add Tank Bigsby", "Josh Allen or Jalen Hurts": these need the original capitals.
const ADD_PLAYER = /\badd\s+[A-Z][\w.'’-]+\s+[A-Z]/;
const NAME_OR_NAME = /\b[A-Z][\w.'’-]+\s+[A-Z][\w.'’-]+\s+or\s+[A-Z][\w.'’-]+\s+[A-Z][\w.'’-]+/;

export function detectIntent(message: string): ChatIntent {
  const lower = message.toLowerCase();
  for (const [intent, pattern] of PATTERNS) {
    if (pattern.test(lower)) return intent;
    if (intent === "waiver" && ADD_PLAYER.test(message)) return "waiver";
  }
  if (NAME_OR_NAME.test(message)) return "start_sit";
  return "general";
}

/**
 * Whether a question goes to the league-aware advisor. Only this week's start/sit about named
 * players or one position keeps the detailed head-to-head flow; a general question that names
 * players ("Is Bijan or Gibbs the better long-term hold?") must not get a this-week START verdict.
 */
export function usesAdvisor(
  intent: ChatIntent,
  mentionedPlayers: number,
  requestedPosition: string | null | undefined,
  hasTeam: boolean
): boolean {
  if (intent === "start_sit") return mentionedPlayers === 0 && !requestedPosition;
  // Without a team the advisor has no player data, so named players keep the stats-backed flow.
  if (intent === "general" && mentionedPlayers > 0 && !hasTeam) return false;
  return true;
}

/**
 * Second pass once the route knows how many players the question names: "josh allen or jalen
 * hurts?" (lowercase) or "Mahomes or Allen?" is a start/sit question even though the capitalised
 * name pattern missed it. Long-term phrasing stays general.
 */
export function refineIntent(intent: ChatIntent, message: string, mentionedPlayers: number): ChatIntent {
  const lower = message.toLowerCase();
  if (intent === "general" && mentionedPlayers >= 2 && /\bor\b|\bvs\.?\b|\bversus\b/.test(lower) && !LONG_TERM.test(lower)) {
    return "start_sit";
  }
  return intent;
}
