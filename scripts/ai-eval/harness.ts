// scripts/ai-eval/harness.ts
// Run one question through the real /fantasy-chat route, on the saved league, and capture the
// prompt the backend built and the reply it sent.

import fs from "fs";
import http from "http";
import path from "path";
import { installTape } from "./tape";

export const SNAPSHOT_DIR = path.join(__dirname, "snapshot");
export const TAPE_FILE = path.join(SNAPSHOT_DIR, "tape.json.gz");
export const META_FILE = path.join(SNAPSHOT_DIR, "meta.json");

export type Meta = { leagueId: string; rosterId: number; ownerId: string; recordedAt: number; nflState: any };

/** Freeze the clock so "this week" and game kickoffs match the recording. */
export function pinClock(ms: number) {
  const RealDate = Date;
  class FixedDate extends RealDate {
    constructor(...args: any[]) {
      if (args.length === 0) super(ms);
      else super(...(args as [any]));
    }
    static now() {
      return ms;
    }
  }
  (globalThis as any).Date = FixedDate;
  return () => {
    (globalThis as any).Date = RealDate;
  };
}

export type ChatResult = { status: number; reply: string; prompt: string | null; prefix: string; ms: number };

export async function startHarness(
  mode: "record" | "replay",
  opts: { stubModel: boolean; baseFetch?: (url: any, init?: any) => Promise<any> }
) {
  const tape = installTape(mode, TAPE_FILE, opts.baseFetch);
  const meta: Meta | null = fs.existsSync(META_FILE) ? JSON.parse(fs.readFileSync(META_FILE, "utf8")) : null;
  const unpin = mode === "replay" && meta ? pinClock(meta.recordedAt) : () => {};

  // Patch the model calls (routes call llm_1.generateWithLLM at call time, so this reroutes them).
  const llm = require("../../app/backend/services/llm");
  const realGenerate = llm.generateWithLLM;
  const realStream = llm.streamWithLLM;
  let lastPrompt: string | null = null;
  llm.generateWithLLM = async (prompt: string, t?: number) => {
    lastPrompt = prompt;
    return opts.stubModel ? "" : realGenerate(prompt, t);
  };
  llm.streamWithLLM = async (prompt: string, onToken: (s: string) => void) => {
    lastPrompt = prompt;
    return opts.stubModel ? "" : realStream(prompt, onToken);
  };

  // Keep the computed text shown before the model's words, so grading can tell them apart.
  const advisor = require("../../app/backend/services/advisor");
  const realAdvisor = advisor.handleAdvisorQuestion;
  let lastPrefix = "";
  advisor.handleAdvisorQuestion = async (...args: any[]) => {
    const r = await realAdvisor(...args);
    lastPrefix = r?.prefix ?? "";
    return r;
  };

  const express = require(require.resolve("express", { paths: [path.join(__dirname, "../../app/backend")] }));
  const { registerRoutes } = require("../../app/backend/routes");
  const app = express();
  app.use(express.json({ limit: "10mb" }));
  const router = express.Router();
  registerRoutes(router);
  app.use(router);
  const server: http.Server = await new Promise(r => {
    const s = app.listen(0, "127.0.0.1", () => r(s));
  });
  const port = (server.address() as any).port;

  const quiet = { log: console.log, warn: console.warn };

  async function ask(message: string, myTeam: any, selectedWeek?: number): Promise<ChatResult> {
    lastPrompt = null;
    lastPrefix = "";
    const body = JSON.stringify({ message, myTeam, selectedWeek, stream: false });
    const started = performance.now();
    console.log = () => {};
    console.warn = () => {};
    try {
      const { status, text } = await new Promise<{ status: number; text: string }>((resolve, reject) => {
        const req = http.request(
          { host: "127.0.0.1", port, path: "/fantasy-chat", method: "POST", headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } },
          res => {
            let data = "";
            res.on("data", c => (data += c));
            res.on("end", () => resolve({ status: res.statusCode ?? 0, text: data }));
          }
        );
        req.on("error", reject);
        req.end(body);
      });
      let reply = text;
      try {
        reply = JSON.parse(text).reply ?? text;
      } catch {}
      return { status, reply, prompt: lastPrompt, prefix: lastPrefix, ms: performance.now() - started };
    } finally {
      console.log = quiet.log;
      console.warn = quiet.warn;
    }
  }

  return {
    meta,
    tape,
    ask,
    async close() {
      await new Promise(r => server.close(r));
      llm.generateWithLLM = realGenerate;
      llm.streamWithLLM = realStream;
      advisor.handleAdvisorQuestion = realAdvisor;
      tape.uninstall();
      unpin();
    },
  };
}

/** The team as a case asks it: the saved team, minus any players the case removes. */
export function teamForCase(team: any, removePlayers: string[] = []) {
  if (!removePlayers.length) return team;
  const gone = new Set(team.players.filter((p: any) => removePlayers.includes(p.fullName)).map((p: any) => p.playerId));
  return { ...team, players: team.players.filter((p: any) => !gone.has(p.playerId)), starters: team.starters.filter((id: string) => !gone.has(id)) };
}
