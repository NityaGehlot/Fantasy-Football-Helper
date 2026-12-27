import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { installTape } from "../../scripts/ai-eval/tape";

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "tape-")), "tape.json.gz");
const stubFetch = (calls: string[]) => async (url: string) => {
  calls.push(url);
  return { ok: true, status: 200, text: async () => JSON.stringify({ url }), json: async () => ({ url }) } as any;
};
const backendFetch = () => require(require.resolve("node-fetch", { paths: [path.join(__dirname, "../../app/backend")] })).default;

test("record then replay returns the same body without calling the network", async () => {
  const file = tmp();
  const calls: string[] = [];
  const rec = installTape("record", file, stubFetch(calls));
  const r1 = await backendFetch()("https://api.sleeper.app/v1/league/1");
  assert.deepEqual(await r1.json(), { url: "https://api.sleeper.app/v1/league/1" });
  rec.save(); rec.uninstall();

  const rep = installTape("replay", file, stubFetch(calls));
  const r2 = await backendFetch()("https://api.sleeper.app/v1/league/1");
  assert.equal(r2.ok, true);
  assert.deepEqual(await r2.json(), { url: "https://api.sleeper.app/v1/league/1" });
  assert.equal(calls.length, 1); // replay didn't call out
  rep.uninstall();
});

test("a replay miss throws a clear error", async () => {
  const file = tmp();
  const rec = installTape("record", file, stubFetch([])); rec.save(); rec.uninstall();
  const rep = installTape("replay", file, stubFetch([]));
  await assert.rejects(backendFetch()("https://x"), /Tape miss: GET https:\/\/x/);
  rep.uninstall();
});

test("model calls always go to the real model, never the tape", async () => {
  const file = tmp();
  const calls: string[] = [];
  const rec = installTape("record", file, stubFetch(calls));
  await backendFetch()("http://127.0.0.1:11434/api/generate", { method: "POST", body: "{}" });
  rec.save(); rec.uninstall();
  const rep = installTape("replay", file, stubFetch(calls));
  await backendFetch()("http://127.0.0.1:11434/api/generate", { method: "POST", body: "{}" });
  assert.equal(calls.length, 2);
  rep.uninstall();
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
