// app/backend/services/liveShared.ts
// Pure helpers shared by the backend and the app (no network, no Node modules): ESPN scoreboard
// parsing and Sleeper stat-row reading. The app uses them to build the live scoreboard in the
// browser when the backend isn't reachable.

import { normalizeTeam } from "../utils/names";

export type GameState = {
  team: string;
  opponent: string;
  homeAway: "home" | "away";
  state: "pre" | "in" | "post";
  period: number;
  clock: string;
  // "Sun 1:00 PM", "Q3 4:12", "Halftime", "Final"
  detail: string;
  kickoff: string | null;
  teamScore: number | null;
  opponentScore: number | null;
  // Venue details for weather: indoors (dome or closed roof), neutral site (e.g. London), host team
  indoor?: boolean | null;
  neutralSite?: boolean;
  homeTeam?: string;
};

// Turn one ESPN scoreboard event into a GameState for each team in it.
export function parseScoreboardEvent(event: any): GameState[] {
  const competition = event?.competitions?.[0];
  const competitors = competition?.competitors ?? [];
  if (competitors.length !== 2) return [];
  const status = competition?.status ?? event?.status ?? {};
  const rawState = String(status?.type?.state ?? "pre");
  const state: GameState["state"] = rawState === "in" ? "in" : rawState === "post" ? "post" : "pre";
  const detail = String(status?.type?.shortDetail ?? status?.type?.detail ?? "");

  const venue = competition?.venue ?? {};
  const indoor = typeof venue?.indoor === "boolean" ? venue.indoor : null;
  const neutralSite = Boolean(competition?.neutralSite);
  const home = competitors.find((c: any) => c?.homeAway === "home") ?? competitors[0];
  const homeTeam = normalizeTeam(home?.team?.abbreviation);

  return competitors.map((c: any, i: number) => {
    const other = competitors[1 - i];
    return {
      team: normalizeTeam(c?.team?.abbreviation),
      opponent: normalizeTeam(other?.team?.abbreviation),
      homeAway: c?.homeAway === "home" ? "home" : "away",
      state,
      period: Number(status?.period) || 0,
      clock: String(status?.displayClock ?? ""),
      detail,
      kickoff: event?.date ?? null,
      teamScore: state === "pre" ? null : Number(c?.score) || 0,
      opponentScore: state === "pre" ? null : Number(other?.score) || 0,
      indoor,
      neutralSite,
      homeTeam,
    };
  });
}

export type StatRow = { id: string; position: string; stats: Record<string, number> };

/** Either response form -> rows with id, position (when Sleeper includes it) and stats. */
export function toStatRows(data: any): StatRow[] {
  const rows: any[] = Array.isArray(data)
    ? data
    : Object.entries(data ?? {}).map(([player_id, v]: [string, any]) => (v && typeof v === "object" && "stats" in v ? { player_id, ...v } : { player_id, stats: v }));
  return rows
    .filter(r => r?.player_id && r?.stats && typeof r.stats === "object")
    .map(r => ({ id: String(r.player_id), position: String(r.player?.position ?? r.position ?? "").toUpperCase(), stats: r.stats }));
}
