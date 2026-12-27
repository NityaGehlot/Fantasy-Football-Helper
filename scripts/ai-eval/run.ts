// scripts/ai-eval/run.ts
// Ask every test question against the saved league and grade the answers.
//   npm run ai-eval -- --model ollama:mistral:latest --runs 3 --label baseline-mistral
//   npm run ai-eval -- --model anthropic:claude-haiku-5-5 --runs 1 --label haiku
// Optional: --only id1,id2 to ask a few questions.
// Writes docs/ai-eval/<label>.md and docs/ai-eval/<label>.replies.json.

import fs from "fs";
import path from "path";
import zlib from "zlib";
import { CASES } from "./cases";
import { startHarness, teamForCase, TAPE_FILE, SNAPSHOT_DIR } from "./harness";
import { grade, CHECKS, CheckName, CheckResult, EvalCase } from "../../app/backend/eval/grade";

const arg = (name: string, dflt?: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
const modelArg = arg("model", "ollama:mistral:latest")!;
const runs = Math.max(1, Number(arg("runs", "1")));
const label = arg("label", modelArg.replace(/[^a-z0-9.-]+/gi, "-"))!;
const only = arg("only")?.split(",");

const [provider, ...rest] = modelArg.split(":");
const model = rest.join(":");
process.env.LLM_PROVIDER = provider;
if (provider === "anthropic") process.env.ANTHROPIC_MODEL = model;
else process.env.OLLAMA_MODEL = model;
process.env.LLM_TEMPERATURE = "0";

// $ per million tokens (input, output), from the Claude API price list.
const PRICES: Record<string, [number, number]> = {
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-sonnet-5-6": [2, 10],
  "claude-opus-5-6": [4, 20],
};

type Status = "ok" | "error" | "no-model";
type RunRecord = {
  caseId: string;
  run: number;
  status: Status;
  ms: number;
  reply: string;
  prefix: string;
  checks: Record<CheckName, CheckResult> | null;
  notes: string[];
  tokens?: { input: number; output: number };
};

const POSITIONS = ["QB", "RB", "WR", "TE", "K", "DEF"];
const surname = (full: string) => full.split(" ").filter(w => !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).slice(-1)[0];

/** Injured starters a start/sit answer should mention: the named ones, or those at the asked
 *  position, or (for the whole lineup) all of them. Other kinds of question aren't checked. */
export function injuredFor(c: EvalCase, team: any, players: Record<string, any>): string[] {
  if (c.kind !== "start_sit") return [];
  const q = c.question.toLowerCase();
  const starters = team.players.filter((p: any) => p.isStarter && players[p.playerId]?.injury_status);
  const named = starters.filter((p: any) => q.includes(surname(p.fullName).toLowerCase()));
  if (named.length) return named.map((p: any) => p.fullName);
  if (team.players.some((p: any) => q.includes(surname(p.fullName).toLowerCase()))) return [];
  const pos = POSITIONS.find(p => new RegExp(`\\b${p}s?\\b`).test(c.question));
  return starters.filter((p: any) => !pos || p.position === pos).map((p: any) => p.fullName);
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

async function main() {
  const tape = JSON.parse(zlib.gunzipSync(fs.readFileSync(TAPE_FILE)).toString("utf8"));
  const players: Record<string, any> = JSON.parse(tape["GET https://api.sleeper.app/v1/players/nfl"].body);
  const allNames = Object.values(players).map((p: any) => p.full_name).filter(Boolean);
  const team = JSON.parse(fs.readFileSync(path.join(SNAPSHOT_DIR, "team.json"), "utf8"));

  const h = await startHarness("replay", { stubModel: false });
  const llm = require("../../app/backend/services/llm");
  const records: RunRecord[] = [];
  const cases = CASES.filter(c => !only || only.includes(c.id));
  for (let run = 1; run <= runs; run++) {
    for (const c of cases) {
      const myTeam = teamForCase(team, c.setup?.removePlayers);
      llm.lastUsage.input = 0;
      llm.lastUsage.output = 0;
      const r = await h.ask(c.question, myTeam);
      const failed = /\(AI explanation unavailable|⚠️ AI returned an error|⚠️ AI returned no text/.test(r.reply);
      const status: Status = !r.prompt ? "no-model" : failed ? "error" : "ok";
      const g =
        status === "ok"
          ? grade(c, {
              reply: r.reply,
              prefix: r.prefix,
              dataText: r.prompt ?? "",
              roster: myTeam.players.map((p: any) => p.fullName),
              allNames,
              injured: injuredFor(c, myTeam, players),
              positions: Object.fromEntries(myTeam.players.map((p: any) => [p.fullName, p.position])),
            })
          : null;
      records.push({
        caseId: c.id,
        run,
        status,
        ms: Math.round(r.ms),
        reply: r.reply,
        prefix: r.prefix,
        checks: g?.checks ?? null,
        notes: g?.notes ?? [],
        tokens: provider === "anthropic" ? { ...llm.lastUsage } : undefined,
      });
      const fails = g ? CHECKS.filter(k => g.checks[k] === "fail") : [];
      console.log(`run ${run} ${c.id.padEnd(18)} ${status.padEnd(8)} ${(r.ms / 1000).toFixed(1)}s ${fails.length ? "FAIL " + fails.join(",") : ""}`);
    }
  }
  await h.close();
  write(cases, records);
}

function write(cases: EvalCase[], records: RunRecord[]) {
  const out = path.join(__dirname, "../../docs/ai-eval");
  fs.mkdirSync(out, { recursive: true });
  const mark = (r: CheckResult | undefined) => (r === "pass" ? "✓" : r === "fail" ? "✗" : r === "flag" ? "?" : "–");
  const lines: string[] = [];
  lines.push(`# AI answer test: ${label}`, "");
  lines.push(`Model \`${modelArg}\`, ${runs} run(s) per question, temperature 0 where the model takes one. Saved league: scripts/ai-eval/snapshot/meta.json.`, "");
  lines.push(`Checks: ${CHECKS.join(", ")}. ✓ pass, ✗ fail, ? worth a look, – not graded (no model answer). One mark per run.`, "");
  lines.push(`| Question | Status | ${CHECKS.join(" | ")} | Median time |`);
  lines.push(`|---|---|${CHECKS.map(() => "---").join("|")}|---|`);
  for (const c of cases) {
    const rs = records.filter(r => r.caseId === c.id);
    const statuses = [...new Set(rs.map(r => r.status))].join("/");
    const cells = CHECKS.map(k => rs.map(r => mark(r.checks?.[k])).join(""));
    lines.push(`| ${c.id} | ${statuses} | ${cells.join(" | ")} | ${(median(rs.map(r => r.ms)) / 1000).toFixed(1)}s |`);
  }
  const graded = records.filter(r => r.checks);
  const count = (k: CheckName, v: CheckResult) => graded.filter(r => r.checks![k] === v).length;
  const modelMs = records.filter(r => r.status !== "no-model").map(r => r.ms);
  const errors = records.filter(r => r.status === "error").length;
  const totalFails = graded.reduce((n, r) => n + CHECKS.filter(k => r.checks![k] === "fail").length, 0);
  lines.push("", "## Totals", "", "| Check | Pass | Fail | Worth a look |", "|---|---|---|---|");
  for (const k of CHECKS) lines.push(`| ${k} | ${count(k, "pass")} | ${count(k, "fail")} | ${count(k, "flag")} |`);
  lines.push("");
  lines.push(`- Failed checks: **${totalFails}** across ${graded.length} graded answers`);
  lines.push(`- Model errors: ${errors}; answers with no model call: ${records.filter(r => r.status === "no-model").length}`);
  lines.push(`- Median time per model answer: ${(median(modelMs) / 1000).toFixed(1)}s (slowest ${(Math.max(0, ...modelMs) / 1000).toFixed(1)}s)`);
  if (provider === "anthropic") {
    const tin = records.reduce((n, r) => n + (r.tokens?.input ?? 0), 0);
    const tout = records.reduce((n, r) => n + (r.tokens?.output ?? 0), 0);
    const [pi, po] = PRICES[model] ?? [0, 0];
    const answers = records.filter(r => r.status === "ok").length || 1;
    const cost = (tin * pi + tout * po) / 1e6;
    lines.push(`- Tokens: ${tin} in, ${tout} out; cost $${cost.toFixed(4)} for this run, about $${(cost / answers).toFixed(5)} per answer`);
  }
  const notes = records.filter(r => r.notes.length).map(r => `- ${r.caseId} (run ${r.run}): ${r.notes.join("; ")}`);
  if (notes.length) lines.push("", "## What failed", "", ...notes);
  fs.writeFileSync(path.join(out, `${label}.md`), lines.join("\n") + "\n");
  fs.writeFileSync(path.join(out, `${label}.replies.json`), JSON.stringify(records, null, 2));
  console.log(`\nFailed checks: ${totalFails}; errors: ${errors}; median ${(median(modelMs) / 1000).toFixed(1)}s -> docs/ai-eval/${label}.md`);
}

if (require.main === module)
  main().catch(err => {
    console.error(err);
    process.exit(1);
  });
