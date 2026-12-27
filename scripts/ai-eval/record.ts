// scripts/ai-eval/record.ts
// Save the league data every test question needs, once, so later runs replay it exactly.
//   npx ts-node --transpile-only scripts/ai-eval/record.ts          record (needs network)
//   npx ts-node --transpile-only scripts/ai-eval/record.ts --check  replay and compare prompts

import fs from "fs";
import path from "path";
import { CASES } from "./cases";
import { META_FILE, SNAPSHOT_DIR, startHarness, teamForCase } from "./harness";
import { buildTeamPayload } from "./teamPayload";

const LEAGUE_ID = "1373341326396907520";
const ROSTER_ID = 4;
const PROMPTS_FILE = path.join(SNAPSHOT_DIR, "prompts.json");
const TEAM_FILE = path.join(SNAPSHOT_DIR, "team.json");

async function record() {
  const realFetch = require(require.resolve("node-fetch", { paths: [path.join(__dirname, "../../app/backend")] })).default;
  // The saved season is past its trade deadline; lift it so trade questions get real answers.
  const baseFetch = async (url: any, init?: any) => {
    const res = await realFetch(url, init);
    if (String(url) !== `https://api.sleeper.app/v1/league/${LEAGUE_ID}`) return res;
    const league = await res.json();
    league.settings = { ...league.settings, trade_deadline: 99 };
    const body = JSON.stringify(league);
    return { ok: res.ok, status: res.status, text: async () => body, json: async () => JSON.parse(body) };
  };
  fs.rmSync(path.join(SNAPSHOT_DIR, "tape.json.gz"), { force: true });
  fs.rmSync(META_FILE, { force: true });
  const h = await startHarness("record", { stubModel: true, baseFetch });
  const recordedAt = Date.now();
  const nflState = await (await realFetch("https://api.sleeper.app/v1/state/nfl")).json();
  const team = await buildTeamPayload(LEAGUE_ID, ROSTER_ID);
  const prompts: Record<string, string | null> = {};
  for (const c of CASES) {
    const r = await h.ask(c.question, teamForCase(team, c.setup?.removePlayers));
    prompts[c.id] = r.prompt;
    console.log(`${c.id}: HTTP ${r.status}, prompt ${r.prompt ? r.prompt.length + " chars" : "none"} — ${r.reply.slice(0, 80).replace(/\n/g, " ")}`);
  }
  h.tape.save();
  await h.close();
  fs.writeFileSync(META_FILE, JSON.stringify({ leagueId: LEAGUE_ID, rosterId: ROSTER_ID, ownerId: team.ownerId, recordedAt, nflState }, null, 2));
  fs.writeFileSync(TEAM_FILE, JSON.stringify(team, null, 2));
  fs.writeFileSync(PROMPTS_FILE, JSON.stringify(prompts, null, 2));
  console.log(`Saved ${Object.keys(h.tape.tape).length} responses.`);
}

async function check() {
  const want = JSON.parse(fs.readFileSync(PROMPTS_FILE, "utf8"));
  const team = JSON.parse(fs.readFileSync(TEAM_FILE, "utf8"));
  const h = await startHarness("replay", { stubModel: true });
  let bad = 0;
  for (const c of CASES) {
    const r = await h.ask(c.question, teamForCase(team, c.setup?.removePlayers));
    const same = r.prompt === want[c.id];
    if (!same) bad++;
    console.log(`${same ? "same" : "DIFFERENT"}  ${c.id}`);
  }
  await h.close();
  if (bad) {
    console.error(`${bad} prompt(s) differ on replay`);
    process.exit(1);
  }
}

(process.argv.includes("--check") ? check() : record()).catch(err => {
  console.error(err);
  process.exit(1);
});
