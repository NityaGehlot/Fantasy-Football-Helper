// services/FantasyChatbot.ts

import { getApiBaseUrl, isLocalApi } from "./apiBaseUrl";
import { getLocalAiSettings, streamLocalAi, type LocalAiSettings } from "./localAi";

// ---- Types ----
export type PlayerStats = any[];      // must be array (not null)
export type MatchupData = any[];      // same here
export type TeamPlayerPayload = {
  playerId: string;
  fullName: string;
  position: string;
  team: string;
  isStarter: boolean;
};

export type MyTeamPayload = {
  leagueId: string;
  ownerId: string;
  rosterId: number;
  teamName: string;
  players: TeamPlayerPayload[];
  starters: string[];
  starterSlotsByPosition?: Partial<Record<"QB" | "RB" | "WR" | "TE" | "K" | "DEF", number>>;
};

// ---- Chatbot Function ----
export async function fantasyChatResponse(
  userMessage: string,
  playerStats: PlayerStats = [],     // kept for compatibility; not sent
  matchupData: MatchupData = [],     // kept for compatibility; not sent
  selectedWeek?: number,
  myTeam?: MyTeamPayload | null
): Promise<string> {
  try {
    const res = await fetch(`${getApiBaseUrl()}/fantasy-chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: userMessage,
        selectedWeek,
        myTeam,
      }),
    });

    if (!res.ok) {
      console.error("Backend response error:", res.status, await res.text());
      return "⚠️ Failed to reach chatbot.";
    }

    const data = await res.json() as { reply?: string };

    return data.reply ?? "⚠️ No reply from chatbot.";
  } catch (err) {
    console.error("Chatbot fetch error:", err);
    return "⚠️ Failed to reach chatbot.";
  }
}

/** Same note the server adds when the AI fails and the computed answer is shown instead. */
export const FALLBACK_NOTE = "\n\n(AI explanation unavailable — showing the computed answer.)";
export const WAKING_UP = "Waking up the server…";
// A free server takes about a minute to wake: retry for about 90 s in total.
const WAKE_WAITS_MS = [10000, 20000, 30000, 30000];
const STILL_ASLEEP = "⚠️ The server is still waking up. Please ask again in a minute.";

type ChatDeps = {
  fetchFn?: typeof fetch;
  settings?: LocalAiSettings;
  baseUrl?: string;
  wait?: (ms: number) => Promise<void>;
  /** Stops the request when the person taps Stop */
  signal?: AbortSignal;
};


/**
 * Ask the chatbot and receive the answer as it's written. onText gets the full text so far
 * while streaming; quick JSON replies (and errors) are only returned, not passed to onText.
 * Streams on web (where fetch exposes a readable body); elsewhere it falls back to one reply.
 *
 * On the hosted site the server has no AI: with "AI on your computer" turned on it sends back
 * the question ({ mode: "prompt" }) and the browser asks the local AI; otherwise it answers with
 * the computed advice. A free server that is asleep gets one retry while it wakes up.
 */
export async function streamFantasyChatResponse(
  userMessage: string,
  onText: (textSoFar: string) => void,
  selectedWeek?: number,
  myTeam?: MyTeamPayload | null,
  deps: ChatDeps = {}
): Promise<string> {
  const fetchFn = deps.fetchFn ?? fetch;
  const baseUrl = deps.baseUrl ?? getApiBaseUrl();
  const wait = deps.wait ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)));
  const settings = deps.settings ?? (await getLocalAiSettings());
  const canStream = typeof (globalThis as any).ReadableStream !== "undefined" && typeof TextDecoder !== "undefined";

  const post = () =>
    fetchFn(`${baseUrl}/fantasy-chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: userMessage, selectedWeek, myTeam, stream: canStream, localAi: settings.enabled }),
      signal: deps.signal,
    });

  try {
    const asleep = (r: Response | null) => !r || r.status === 502 || r.status === 503;
    let res: Response | null = await post().catch(() => null);
    if (asleep(res) && !isLocalApi(baseUrl)) {
      for (const ms of WAKE_WAITS_MS) {
        onText(WAKING_UP);
        await wait(ms);
        res = await post().catch(() => null);
        if (!asleep(res)) break;
      }
      if (asleep(res)) return STILL_ASLEEP;
    }
    if (!res) throw new Error("No response");

    const type = res.headers.get("content-type") || "";
    // Only take the stream reader for streamed text: taking it locks the body, so a JSON reply
    // could no longer be read.
    const reader = type.includes("text/plain") ? (res as any).body?.getReader?.() : null;
    if (!reader) {
      // JSON reply (quick answers, the question for the local AI, errors, or no streaming support)
      const data = (await res.json().catch(() => ({}))) as {
        reply?: string;
        mode?: string;
        prompt?: string;
        prefix?: string;
        fallback?: string;
      };
      if (data.mode === "prompt" && typeof data.prompt === "string") {
        return askLocalAi(data.prompt, data.prefix ?? "", data.fallback ?? "", settings, onText, fetchFn);
      }
      return data.reply ?? (res.ok ? "⚠️ No reply from chatbot." : "⚠️ Failed to reach chatbot.");
    }

    const decoder = new TextDecoder();
    let text = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      onText(text);
    }
    text += decoder.decode();
    onText(text);
    return text || "⚠️ No reply from chatbot.";
  } catch (err) {
    console.error("Chatbot fetch error:", err);
    return "⚠️ Failed to reach chatbot.";
  }
}

/** Show the computed part first, then the local AI's words; keep what was written if it stops. */
async function askLocalAi(
  prompt: string,
  prefix: string,
  fallback: string,
  settings: LocalAiSettings,
  onText: (textSoFar: string) => void,
  fetchFn: typeof fetch
): Promise<string> {
  let written = "";
  if (prefix) onText(prefix);
  try {
    const text = await streamLocalAi(prompt, settings, t => {
      written = t;
      onText(prefix + t);
    }, fetchFn);
    return prefix + (text || fallback || "⚠️ AI returned no text.");
  } catch (err) {
    console.warn("Local AI error:", err);
    // Keep what the AI wrote, then the computed answer, so the advice is complete.
    if (written) return prefix + written + (fallback ? `\n\n${fallback}` : "") + FALLBACK_NOTE;
    if (fallback) return prefix + fallback + FALLBACK_NOTE;
    return prefix ? prefix + FALLBACK_NOTE.trim() : "⚠️ Couldn't reach the AI on your computer. Check Settings › Use AI on your computer.";
  }
}
