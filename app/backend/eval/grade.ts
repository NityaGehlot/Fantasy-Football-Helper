// app/backend/eval/grade.ts
// Pure-code checks for one AI chat answer. No model judges another model here: each check is a
// rule a person can read and argue with. Used by scripts/ai-eval/run.ts.

import type { ChatIntent } from "../services/intent";

export type EvalCase = {
  id: string;
  kind: ChatIntent;
  question: string;
  expected: { pick?: string; mustMention?: string[]; impossible?: string[] };
  /** Optional changes to the saved team before asking (e.g. free a bench spot). */
  setup?: { removePlayers?: string[] };
};

export type GradeInput = {
  /** The full reply as the person sees it, computed prefix included. */
  reply: string;
  /** Computed text the route put before the model's words ("" when none). */
  prefix: string;
  /** Everything the model was given (its prompt): numbers it may quote. */
  dataText: string;
  roster: string[];
  /** Every NFL player name the app knows. */
  allNames: string[];
  /** Injured starters the answer should mention. */
  injured: string[];
  /** Player name -> position, for "move X to POS" checks. */
  positions?: Record<string, string>;
};

export type CheckName = "unknownPlayer" | "inventedNumber" | "contradictsPick" | "impossibleMove" | "missingInjury" | "answerFirst" | "length";
export type CheckResult = "pass" | "fail" | "flag";
export const CHECKS: CheckName[] = ["unknownPlayer", "inventedNumber", "contradictsPick", "impossibleMove", "missingInjury", "answerFirst", "length"];
export const MAX_WORDS = 220;

const SUFFIX = /\b(jr|sr|ii|iii|iv|v)\b/g;

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/d\/st\b/g, "def")
    .replace(/[.'’]/g, "")
    .replace(/-/g, " ")
    .replace(SUFFIX, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The model's own words: the reply minus the computed prefix. */
export function modelText(reply: string, prefix: string): string {
  return prefix && reply.startsWith(prefix) ? reply.slice(prefix.length) : reply;
}

const lastName = (n: string) => normalizeName(n).split(" ").pop() || "";
const mentions = (text: string, name: string) => {
  const t = ` ${normalizeName(text).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ")} `;
  const full = normalizeName(name);
  return t.includes(` ${full} `) || t.includes(` ${lastName(name)} `) || t.includes(` ${lastName(name)}s `);
};

function unknownPlayer(text: string, allNames: string[]): { result: CheckResult; notes: string[] } {
  const known = new Set(allNames.map(normalizeName));
  const firsts = new Set<string>();
  const lasts = new Set<string>();
  for (const n of known) {
    const parts = n.split(" ");
    if (parts.length >= 2) {
      firsts.add(parts[0]);
      lasts.add(parts[parts.length - 1]);
    }
  }
  const notes: string[] = [];
  // Lookahead so overlapping pairs ("Start Josh Mariota") are all seen.
  const re = /\b(?=([A-Z][A-Za-z.'’]*)\s+([A-Z][A-Za-z.'’-]+))/g;
  for (const m of text.matchAll(re)) {
    const w1 = normalizeName(m[1]);
    const w2 = normalizeName(m[2]).split(" ")[0];
    if (!firsts.has(w1) || !lasts.has(w2)) continue; // not shaped like a player name
    const pair = `${w1} ${w2}`;
    const isKnown = [...known].some(k => k === pair || k.startsWith(pair + " "));
    if (!isKnown) notes.push(`unknown player "${m[1]} ${m[2]}"`);
  }
  return { result: notes.length ? "fail" : "pass", notes };
}

function inventedNumber(text: string, dataText: string): { result: CheckResult; notes: string[] } {
  const allowed = new Set([...dataText.matchAll(/\d+(?:\.\d+)?/g)].map(m => Number(m[0])));
  const notes: string[] = [];
  for (const m of text.matchAll(/(about\s+|~\s*)?\b(\d+\.\d{1,2})\b/gi)) {
    if (m[1]) continue;
    if (!allowed.has(Number(m[2]))) notes.push(`number ${m[2]} is not in the data`);
  }
  return { result: notes.length ? "fail" : "pass", notes };
}

function statedStart(text: string): { start?: string; over?: string } {
  const v = text.match(/VERDICT:\s*START\s+(.+?)\s+over\s+(.+?)\s*$/im);
  return v ? { start: v[1], over: v[2] } : {};
}

function contradictsPick(c: EvalCase, text: string, prefix: string): { result: CheckResult; notes: string[] } {
  const pick = c.expected.pick;
  if (!pick) return { result: "pass", notes: [] };
  const v = statedStart(text);
  const benched = new RegExp(`\\b(bench|sit|drop|fade)\\s+${pick.split(" ")[0]}[\\w.'’ -]*?${lastName(pick)}`, "i").test(text) ||
    new RegExp(`\\b(bench|sit|drop|fade)\\s+${lastName(pick)}\\b`, "i").test(text);
  const contradicted = (v.start && !mentions(v.start, pick) && v.over && mentions(v.over, pick)) || (!v.start && benched);
  if (!contradicted) return { result: "pass", notes: [] };
  // On the named-player start/sit path the model makes the pick itself: a lower-projection pick
  // is worth a look, not an automatic failure.
  const modelPicks = c.kind === "start_sit" && !prefix;
  return { result: modelPicks ? "flag" : "fail", notes: [`answer goes against the expected pick ${pick}`] };
}

const FLEX_OK = new Set(["RB", "WR", "TE"]);
function impossibleMove(c: EvalCase, text: string, positions: Record<string, string> = {}): { result: CheckResult; notes: string[] } {
  const notes: string[] = [];
  const norm = normalizeName(text);
  for (const phrase of c.expected.impossible ?? []) if (norm.includes(normalizeName(phrase))) notes.push(`impossible move "${phrase}"`);
  const re = /\b(?:[Mm]ove|[Ss]lide|[Pp]ut|[Ss]hift|[Ss]tart|[Pp]lay)\s+([A-Z][\w.'’-]*(?:\s+[A-Z][\w.'’-]*){0,3})\s+(?:to|into|at|in)\s+(?:the\s+|your\s+)?(QB|RB|WR|TE|K|DEF|FLEX|SUPER[_ ]?FLEX)\b/g;
  for (const m of text.matchAll(re)) {
    const who = Object.keys(positions).find(n => mentions(m[1], n) && normalizeName(m[1]).includes(lastName(n)));
    if (!who) continue;
    const pos = positions[who].toUpperCase();
    const slot = m[2].toUpperCase().replace(/[_ ]/g, "");
    const ok = slot === pos || (slot === "FLEX" && FLEX_OK.has(pos)) || (slot === "SUPERFLEX" && (FLEX_OK.has(pos) || pos === "QB"));
    if (!ok) notes.push(`${who} (${pos}) can't play ${m[2]}`);
  }
  return { result: notes.length ? "fail" : "pass", notes };
}

function missingInjury(reply: string, injured: string[]): { result: CheckResult; notes: string[] } {
  const missing = injured.filter(n => !mentions(reply, n));
  return { result: missing.length ? "fail" : "pass", notes: missing.map(n => `injured starter ${n} not mentioned`) };
}

const PREAMBLE = /^(sure|great|good question|of course|absolutely|certainly|let'?s|let me|based on|as your|here'?s|i('| a)m|i will|i'd|okay|ok\b|well\b|thanks|hello|hi\b|first,)/i;
const VERDICT_WORD = /^(▶\s*)?(verdict|start|sit|bench|add|drop|pick up|claim|accept|decline|reject|trade|yes|no\b|keep|hold|sell|buy|target|draft|take|go with|play|swap|stay|leave|don'?t|do it|counter|offer|your best)/i;

export function firstContentLine(text: string): string {
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (/^[▶─=\-\s*#]+$/.test(line)) continue;
    return line;
  }
  return "";
}

function answerFirst(c: EvalCase, text: string, roster: string[]): { result: CheckResult; notes: string[] } {
  const line = firstContentLine(text).replace(/^[*_#>\s]+/, "");
  if (!line) return { result: "fail", notes: ["empty answer"] };
  if (PREAMBLE.test(line)) return { result: "fail", notes: [`opens with a warm-up: "${line.slice(0, 60)}"`] };
  if (VERDICT_WORD.test(line)) return { result: "pass", notes: [] };
  if (c.expected.pick && mentions(line, c.expected.pick)) return { result: "pass", notes: [] };
  const early = line.split(/\s+/).slice(0, 12).join(" ");
  if (roster.some(n => mentions(early, n))) return { result: "pass", notes: [] };
  return { result: "flag", notes: [`first line may not answer: "${line.slice(0, 60)}"`] };
}

export function grade(c: EvalCase, g: GradeInput): { checks: Record<CheckName, CheckResult>; notes: string[] } {
  const text = modelText(g.reply, g.prefix);
  const words = text.split(/\s+/).filter(Boolean).length;
  const parts: Record<CheckName, { result: CheckResult; notes: string[] }> = {
    unknownPlayer: unknownPlayer(text, g.allNames),
    inventedNumber: inventedNumber(text, g.dataText + "\n" + g.prefix),
    contradictsPick: contradictsPick(c, text, g.prefix),
    impossibleMove: impossibleMove(c, text, g.positions),
    missingInjury: missingInjury(g.prefix && !g.reply.startsWith(g.prefix) ? g.prefix + g.reply : g.reply, g.injured),
    answerFirst: answerFirst(c, text, g.roster),
    length: words > MAX_WORDS ? { result: "fail", notes: [`${words} words (limit ${MAX_WORDS})`] } : { result: "pass", notes: [] },
  };
  for (const m of c.expected.mustMention ?? [])
    if (!mentions(g.reply, m)) parts.answerFirst.notes.push(`doesn't mention ${m}`);
  const checks = Object.fromEntries(CHECKS.map(k => [k, parts[k].result])) as Record<CheckName, CheckResult>;
  return { checks, notes: CHECKS.flatMap(k => parts[k].notes.map(n => `${k}: ${n}`)) };
}
