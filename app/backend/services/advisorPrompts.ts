// app/backend/services/advisorPrompts.ts
// Prompts for roster-wide questions: full lineups, waiver adds/drops, trades, drafts and
// general strategy. All numbers are computed in code first; the model only explains them.

import { ANSWER_STYLE } from "./answerStyle";
import type { TradeIdea, TradePlayer } from "./tradeEngine";
import type { DropOption, PickupSuggestion } from "./waiver";
import type { DraftBoardEntry } from "./draft";
import { playoffNote } from "./playoffSchedule";

export function buildAdvisorInstructions(): string {
  return `
You are a fantasy football advisor for a manager in their Sleeper league.
- Use only the data below. Never invent stats, injuries or news.
- The pre-computed recommendation is the answer: explain it, never reverse it.
- Copy numbers exactly as shown. If a result is within about 1 pt/g, say it's close.
- "pts/g" = projected PPR points per game (injury-adjusted). {playoffs ...} after a player = his weeks 15-17 matchups; when options are close, prefer the easier ones and say so.
- Never move a player into a slot his position can't play.
`;
}

/** The answer shape every advisor prompt asks for: answer first, a few reasons, one warning. */
export function answerFormat(firstLine: string, reasons: string, extra = "", watchOut = "an injury, a tough matchup or a bye"): string {
  return `
${ANSWER_STYLE}

For this answer:
Line 1: ${firstLine}
Then 2-3 short "•" reasons (at most 3): ${reasons}. Use only numbers shown above.
${extra ? extra + "\n" : ""}Last line, only if there is a real risk (${watchOut}): "Watch out: ..." in one line. Otherwise end after the reasons.
Under 120 words in total.
`;
}

const fmt = (p: TradePlayer) =>
  `${p.name} (${p.position}${p.team ? `, ${p.team}` : ""}) — ${p.value.toFixed(2)} pts/g${
    p.injuryStatus && p.injuryStatus !== "ACTIVE" ? ` [${p.injuryStatus}]` : ""
  }${p.rank ? ` · ${p.rank.points.toFixed(2)} pts this season, ${p.rank.pos}${p.rank.position} / #${p.rank.overall} overall` : ""}${
    p.playoff && p.playoff.label !== "unknown" ? ` {${playoffNote(p.playoff)}}` : ""
  }`;

function assemble(title: string, data: string, question: string, format: string): string {
  return `
${buildAdvisorInstructions()}

============================
${title}
============================
${data}

============================
USER QUESTION
============================
${question}

============================
RESPONSE FORMAT
============================
${format}
`;
}

export function rosterBlock(players: TradePlayer[]): string {
  return [...players]
    .sort((a, b) => b.value - a.value)
    .map(p => `• ${fmt(p)}`)
    .join("\n");
}

// ---------- Full lineup ----------
type LineupPlayerLike = { id: string; name: string; position: string; team?: string; value: number; projection?: number; reasons?: string[] };
type LineupSlotLike = { label: string; player: LineupPlayerLike | null; changed: boolean; locked: boolean };

export function buildLineupPrompt(
  question: string,
  lineup: LineupSlotLike[],
  bench: LineupPlayerLike[],
  notes: string[],
  matchupNotes: Record<string, string> = {},
  injuryNotes: string[] = [],
  closeCalls: { slot: string; starter: LineupPlayerLike; bench: LineupPlayerLike; diff: number }[] = []
): string {
  // Each player's reasons (projection, defense weighed by his rank, injuries around him, weather).
  const why = (p: LineupPlayerLike) => {
    const reasons = (p.reasons ?? []).length ? p.reasons! : matchupNotes[p.id] ? [matchupNotes[p.id]] : [];
    return reasons.map(r => `\n    ↳ ${r}`).join("");
  };
  const pts = (p: LineupPlayerLike) => `${(p.projection ?? p.value).toFixed(2)} projected pts (decision score ${p.value.toFixed(2)})`;
  const lineupText = lineup
    .map(l =>
      l.player
        ? `• ${l.label}: ${l.player.name} (${l.player.position}${l.player.team ? `, ${l.player.team}` : ""}) — ${pts(l.player)}${l.locked ? " [game started]" : l.changed ? " [CHANGE from current Sleeper lineup]" : ""}${why(l.player)}`
        : `• ${l.label}: EMPTY — nobody on the roster can play here`
    )
    .join("\n");
  const benchText = bench.map(p => `• ${p.name} (${p.position}${p.team ? `, ${p.team}` : ""}) — ${pts(p)}${why(p)}`).join("\n");
  const closeText = closeCalls.length
    ? closeCalls.map(c => `• ${c.slot}: ${c.starter.name} over ${c.bench.name} (${c.diff.toFixed(2)} apart)`).join("\n")
    : "• None";
  const labels = lineup.map(l => l.label);
  const data = `BEST LINEUP — ${lineup.length} starting slots, in Sleeper's order (pre-computed from Sleeper's projections for THIS week; the user already sees this list)
${lineupText}

BENCH
${bench.length ? benchText : "• (none)"}

INJURIES (Sleeper designation, official practice report and latest injury news)
${injuryNotes.length ? injuryNotes.map(n => `• ${n}`).join("\n") : "• No injuries reported for any of your players."}

NOTES
${notes.length ? notes.map(n => `• ${n}`).join("\n") : "• No bye weeks or empty slots."}

CLOSE CALLS (pre-computed: the ONLY swaps worth mentioning; each bench player can legally play that slot)
${closeText}

HOW THE DECISION WAS MADE: Sleeper's projection is the main factor. It is then adjusted for the defense he faces (a tough defense matters little for an elite player at his position, more for a low-ranked one; a weak defense is a plus for anyone), injuries on his team and the opponent's (e.g. a backup QB hurts his receivers; the lead RB out means more carries for the next RB; a starting WR out means more targets for the others), weather, and his own injury. Defense ranks: 1 = toughest, 32 = easiest.
RULES: Never suggest moving a player into a slot his position can't play (a QB can't play RB/WR/TE/FLEX; only SUPERFLEX takes a QB). A questionable starter is normally fine to start: just say to check his status before kickoff.`;

  return assemble("YOUR LINEUP", data, question, `${answerFormat("say the lineup above is your best one, and name the single most important call in it (the closest swap under CLOSE CALLS, or the biggest projection)", "why the key starters are in, from their projection and the main reason shown (defense, injuries around them, weather); if CLOSE CALLS lists pairs, what separates them", "Do not list the slots again: the user already sees the lineup above. Talk about 3 or 4 players at most.", "any player under INJURIES: name every one, with what it means this week")}`);
}

// ---------- Waivers ----------
export function buildDropForTargetPrompt(
  question: string,
  target: TradePlayer,
  options: DropOption[],
  roster: TradePlayer[],
  balance = "",
  // How waivers work in this league for him (FAAB bid or claim priority), pre-computed
  waiver = ""
): string {
  const best = options[0];
  const top = options.slice(0, 3).map(
    (o, i) =>
      `${i + 1}. Drop ${fmt(o.drop)} → lineup change ${o.netGain >= 0 ? "+" : ""}${o.netGain.toFixed(2)} pts/week${
        o.notes?.length ? `\n   ${o.notes.join("\n   ")}` : ""
      }`
  );
  const verdict =
    best && best.netGain > 0
      ? `ADD ${target.name}, DROP ${best.drop.name}: your starting lineup improves by ${best.netGain.toFixed(2)} pts/week.`
      : best && target.value > best.drop.value
      ? `ADD ${target.name}, DROP ${best.drop.name}: lineup is unchanged this week, but ${target.name} (${target.value.toFixed(2)} pts/g) is a better bench stash than ${best.drop.name} (${best.drop.value.toFixed(2)} pts/g).`
      : `PASS on ${target.name}: he would not beat anyone on your roster (lowest-impact player is ${best?.drop.name ?? "n/a"}).`;

  const data = `PLAYER TO ADD
• ${fmt(target)}

BEST DROP OPTIONS (pre-computed)
${top.join("\n")}

PRE-COMPUTED VERDICT
• ${verdict}

YOUR ROSTER
${rosterBlock(roster)}

ROSTER BALANCE (players per position vs what this league's lineup needs)
${balance}${waiver ? `

WAIVER CLAIM (pre-computed for this league's waiver rules; say this in the answer)
• ${waiver}` : ""}`;

  return assemble("WAIVER DECISION", data, question, `${answerFormat("restate the PRE-COMPUTED VERDICT in one sentence (add who, drop who)", "the add against the drop using the pts/g shown; if the drop is from a position you have too many of, say so", "Then one line naming the other drop options from the list, if any.", "a ⚠️ warning listed for the chosen drop, a waiver-claim note, or an injury")}`);
}

export function buildOpenSpotPrompt(
  question: string,
  spots: { open: number; size: number; used: number; needs: string[]; pickups: { add: TradePlayer; netGain: number; reason: string }[] },
  roster: TradePlayer[],
  balance = "",
  target?: TradePlayer
): string {
  const lines = spots.pickups.length
    ? spots.pickups.map((p, i) => `${i + 1}. ADD ${fmt(p.add)} → ${p.reason}${p.netGain > 0 ? ` (lineup +${p.netGain.toFixed(2)} pts/week)` : ""}`)
    : ["No healthy free agent with points this season is available."];
  return assemble("OPEN ROSTER SPOTS", `YOU HAVE ${spots.open} EMPTY ROSTER SPOT${spots.open === 1 ? "" : "S"} (${spots.used} of ${spots.size} used). NO DROP IS NEEDED: just add a player.
${target ? `THE USER ASKED ABOUT ADDING ${fmt(target)}: tell them they can add him without dropping anyone.\n` : ""}SHORT AT: ${spots.needs.length ? spots.needs.join(", ") : "nothing (roster is balanced)"}

BEST PICKUPS FOR WHAT YOUR TEAM NEEDS (pre-computed, best first)
${lines.join("\n")}

${balance ? `ROSTER BALANCE\n${balance}\n\n` : ""}YOUR ROSTER
${rosterBlock(roster)}`, question, `${answerFormat("say how many open spots you have, that no drop is needed, and the first player to add", "why each listed pickup fits, in order, using the reason shown")}`);
}

export function buildPickupPrompt(question: string, suggestions: PickupSuggestion[], roster: TradePlayer[], balance = ""): string {
  const lines = suggestions.length
    ? suggestions.map(
        (s, i) =>
          `${i + 1}. ADD ${fmt(s.add)} / DROP ${fmt(s.drop)} → lineup change ${s.netGain >= 0 ? "+" : ""}${s.netGain.toFixed(2)} pts/week${
            s.notes?.length ? `\n   ${s.notes.join("\n   ")}` : ""
          }`
      )
    : ["No free agent currently projects better than the players on your roster."];

  return assemble("WAIVER WIRE", `TOP PICKUPS FOR YOUR TEAM (pre-computed, best first)
${lines.join("\n")}

YOUR ROSTER
${rosterBlock(roster)}

ROSTER BALANCE (players per position vs what this league's lineup needs)
${balance}

Mention any ⚠️ roster-balance warning next to the move it belongs to.`, question, `${answerFormat("the single best move first: ADD x / DROP y (+N pts/week), or say there are no worthwhile moves", "the other listed moves, one line each with the pts/g shown", "", "a ⚠️ roster-balance warning or an injury")}`);
}

// ---------- Trades ----------
export function describeTradeIdea(idea: TradeIdea, index?: number): string {
  const label = index !== undefined ? `TRADE IDEA ${index + 1}` : "TRADE";
  return `${label} with ${idea.partner.teamName}
• You give: ${idea.give.map(fmt).join("; ")}
• You get: ${idea.get.map(fmt).join("; ")}
• Your starting lineup change: ${idea.myGain >= 0 ? "+" : ""}${idea.myGain.toFixed(2)} pts/week
• Their starting lineup change: ${idea.theirGain >= 0 ? "+" : ""}${idea.theirGain.toFixed(2)} pts/week
• Value balance: ${(idea.fairness * 100).toFixed(0)}% (100% = equal value on both sides)
${idea.reasons.map(r => `• ${r}`).join("\n")}`;
}

// ---------- Readable trade answers (shown when no AI writes the reply) ----------
const one = (n: number) => n.toFixed(1);
const signed = (n: number) => `${n >= 0 ? "+" : ""}${one(n)}`;
const person = (p: TradePlayer) => {
  const hurt = p.injuryStatus && p.injuryStatus !== "ACTIVE" ? `, ${p.injuryStatus.toLowerCase()}` : "";
  return `${p.name} (${p.position}, ${one(p.value)} pts/g${hurt})`;
};
const swaps = (changes: { in: TradePlayer | null; out: TradePlayer | null }[]) =>
  changes
    .map(c => (c.in && c.out ? `${c.in.name} over ${c.out.name}` : c.in ? `${c.in.name} in an open spot` : c.out ? `loses ${c.out.name}` : ""))
    .filter(Boolean)
    .join(", ");

/** One trade as a short card: who moves, what it does to both lineups, and why. */
export function tradeIdeaReply(idea: TradeIdea, index?: number): string {
  const title = index !== undefined ? `**Trade ${index + 1} with ${idea.partner.teamName}**` : `**Trade with ${idea.partner.teamName}**`;
  const mine = swaps(idea.myLineup ?? []);
  const theirs = swaps(idea.theirLineup ?? []);
  const lines = [
    title,
    `• **Give:** ${idea.give.map(person).join(", ")}`,
    `• **Get:** ${idea.get.map(person).join(", ")}`,
    `• Your lineup ${signed(idea.myGain)} pts/week · theirs ${signed(idea.theirGain)} · ${(idea.fairness * 100).toFixed(0)}% fair`,
  ];
  if (mine) lines.push(`• You start ${mine}`);
  if (theirs) lines.push(`• They start ${theirs}`);
  if (idea.give.length !== idea.get.length) {
    lines.push(idea.get.length > idea.give.length ? "• You'll need to drop a bench player." : `• ${idea.partner.teamName} will need to drop a bench player.`);
  }
  const hurt = idea.get.filter(p => p.injuryStatus && p.injuryStatus !== "ACTIVE");
  if (hurt.length) lines.push(`• Heads up: ${hurt.map(p => p.name).join(" and ")} ${hurt.length === 1 ? "is" : "are"} hurt.`);
  return lines.join("\n");
}

/** Several trades with a one-line intro. */
export function tradeIdeasReply(ideas: TradeIdea[], target?: string): string {
  const intro = target
    ? ideas.length === 1 ? `One offer that gets you ${target}:` : `${ideas.length} offers that get you ${target}:`
    : ideas.length === 1 ? "One trade that helps your lineup:" : `${ideas.length} trades that help your lineup:`;
  return [intro, ...ideas.map((idea, i) => tradeIdeaReply(idea, i))].join("\n\n");
}

export function buildTradeIdeasPrompt(question: string, ideas: TradeIdea[], roster: TradePlayer[], target?: string): string {
  const data = ideas.length
    ? `${target ? `EVERY OFFER BELOW GETS YOU ${target.toUpperCase()}. Only talk about these offers; do not suggest trades without ${target}.\n\n` : ""}${ideas
        .map((idea, i) => describeTradeIdea(idea, i))
        .join("\n\n")}`
    : target
      ? `No offer for ${target} could be built from your roster.`
      : "No trade was found that improves your lineup without hurting the other team's lineup.";

  return assemble("TRADE IDEAS (pre-computed)", `${data}

YOUR ROSTER
${rosterBlock(roster)}`, question, `${answerFormat("the best idea: Give x → Get y from TEAM (+N pts/week for you)", "why it helps you, and why the other manager should say yes from \"Their starting lineup change\"; mention the other ideas in one line each if there are any", "", "an injury on a player you get, or a lopsided value balance")}`);
}

export function buildTradeEvaluationPrompt(
  question: string,
  idea: TradeIdea,
  // A trade the user built and would send: whether to send it, and edits that get a yes
  proposal?: { headline: string; edits: { summary: string; idea: TradeIdea }[] }
): string {
  const verdict = proposal
    ? proposal.headline
    : idea.myGain > 0.5
      ? "ACCEPT / PROPOSE: it improves your starting lineup."
      : idea.myGain >= -0.5
        ? "NEUTRAL: your starting lineup barely changes. Only do it for depth or bye-week reasons."
        : "DECLINE: it makes your starting lineup worse.";
  const edits = proposal?.edits.length
    ? `\n\nSUGGESTED EDITS (pre-computed; each still helps the user and doesn't cost the other team)\n${proposal.edits
        .map(e => `• ${e.summary}: you +${e.idea.myGain.toFixed(1)} pts/week, them ${e.idea.theirGain >= 0 ? "+" : ""}${e.idea.theirGain.toFixed(1)}`)
        .join("\n")}`
    : "";

  return assemble("TRADE EVALUATION (pre-computed)", `${describeTradeIdea(idea)}

PRE-COMPUTED VERDICT
• ${verdict}${edits}`, question, `${answerFormat(
    "restate the PRE-COMPUTED VERDICT in one sentence",
    "what you give up against what you get using the pts/g shown, the effect on your starting lineup, and whether the other team is likely to accept from their lineup change",
    proposal ? "Then one line: send it as is, or which SUGGESTED EDIT to make and why." : "",
    "an injured player in the deal, or a big value gap"
  )}`);
}

// ---------- Draft ----------
export function buildDraftPrompt(question: string, board: DraftBoardEntry[], seasonLabel: string, notes: string[]): string {
  const lines = board.map(
    (p, i) =>
      `${i + 1}. ${p.name} (${p.position}${p.positionRank}, ${p.team || "FA"}) — ${p.value.toFixed(2)} pts/g, value over replacement ${p.vor.toFixed(2)}${
        p.fillsNeed ? " — FILLS A NEED" : ""
      }`
  );

  return assemble("DRAFT BOARD (pre-computed)", `Ranked by value over replacement using ${seasonLabel} stats.
${lines.join("\n")}

NOTES
${notes.map(n => `• ${n}`).join("\n")}`, question, `${answerFormat("the pick: #1 on the board, unless a player within about 1 VOR \"FILLS A NEED\"", "why that pick, and 2-3 next-best names from the board with one short reason each", "Then one line on which position to target next.", "an injured player or a bye-week cluster")}`);
}

// ---------- General ----------
export function buildGeneralPrompt(question: string, roster: TradePlayer[] | null, named: TradePlayer[] = []): string {
  // Players the question names (on any team or free agents), so the answer uses real positions,
  // teams and numbers instead of guessing
  const namedBlock = named.length
    ? `
============================
PLAYERS IN THE QUESTION (real data; use these positions, teams and numbers)
============================
${named.map(pl => `• ${fmt(pl)}`).join("\n")}
`
    : "";
  return `
${buildAdvisorInstructions()}
- This is a general question. Give practical fantasy football advice.
- Only mention specific stats if they appear in YOUR ROSTER or PLAYERS IN THE QUESTION below.
- If the question needs data you don't have, say what the user can ask instead (for example
  "Who should I start this week?", "Who should I drop to pick up [player]?",
  "Give me trade ideas", or "Who should I draft?").

============================
YOUR ROSTER
============================
${roster && roster.length ? rosterBlock(roster) : "Not set. (Pick your team on the Fantasy tab for roster-specific advice.)"}
${namedBlock}
============================
USER QUESTION
============================
${question}

============================
RESPONSE FORMAT
============================
${answerFormat("answer the question directly in one sentence", "practical reasons; quote a number only if it appears in YOUR ROSTER or PLAYERS IN THE QUESTION")}`;
}
