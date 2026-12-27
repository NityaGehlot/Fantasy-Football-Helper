import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { tapedFetch, loadTape, saveTape } from "../../scripts/ai-eval/tape";

// These test the record/replay logic directly, so they don't depend on which node-fetch is
// installed (CI installs only the app's packages, where node-fetch is the ESM v3).
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "tape-")), "tape.json.gz");
const stubFetch = (calls: string[]) => async (url: string) => {
  calls.push(url);
  return { ok: true, status: 200, text: async () => JSON.stringify({ url }), json: async () => ({ url }) } as any;
};

test("record then replay returns the same body without calling the network", async () => {
  const file = tmp();
  const calls: string[] = [];
  const recorded = {};
  const r1 = await tapedFetch("record", recorded, stubFetch(calls))("https://api.sleeper.app/v1/league/1");
  assert.deepEqual(await r1.json(), { url: "https://api.sleeper.app/v1/league/1" });
  saveTape(file, recorded);

  const r2 = await tapedFetch("replay", loadTape(file), stubFetch(calls))("https://api.sleeper.app/v1/league/1");
  assert.equal(r2.ok, true);
  assert.deepEqual(await r2.json(), { url: "https://api.sleeper.app/v1/league/1" });
  assert.equal(calls.length, 1); // replay didn't call out
});

test("a replay miss throws a clear error", async () => {
  await assert.rejects(tapedFetch("replay", {}, stubFetch([]))("https://x"), /Tape miss: GET https:\/\/x/);
});

test("model calls always go to the real model, never the tape", async () => {
  const calls: string[] = [];
  const tape = {};
  await tapedFetch("record", tape, stubFetch(calls))("http://127.0.0.1:11434/api/generate", { method: "POST", body: "{}" });
  assert.deepEqual(tape, {});
  await tapedFetch("replay", tape, stubFetch(calls))("http://127.0.0.1:11434/api/generate", { method: "POST", body: "{}" });
  assert.equal(calls.length, 2);
});

import { teamPayloadFrom } from "../../scripts/ai-eval/teamPayload";

test("team payload matches what the app sends", () => {
  const league = { league_id: "L1", roster_positions: ["QB", "RB", "RB", "WR", "FLEX", "DEF", "BN"] };
  const roster = { roster_id: 3, owner_id: "u3", starters: ["10", "20"], players: ["10", "20", "99"], reserve: null };
  const players = { "10": { full_name: "Josh Allen", position: "QB", team: "buf" }, "20": { position: "DEF", team: "HOU", first_name: "Houston", last_name: "Texans" } };
  const p = teamPayloadFrom(league, roster, { metadata: { team_name: "Bills Mafia" } }, players);
  assert.equal(p.teamName, "Bills Mafia");
  assert.deepEqual(p.starterSlotsByPosition, { QB: 1, RB: 2, WR: 1, DEF: 1 });
  assert.deepEqual(p.players.map((x: any) => [x.fullName, x.team, x.isStarter]), [["Josh Allen", "BUF", true], ["Houston Texans", "HOU", true]]);
  assert.deepEqual(p.reserve, []);
});
