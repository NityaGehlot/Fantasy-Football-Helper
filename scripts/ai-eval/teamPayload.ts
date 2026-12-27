// scripts/ai-eval/teamPayload.ts
// Build the same "my team" object the app sends to /fantasy-chat (see FantasyScreen buildMyTeam).

import path from "path";

const fetchMod = () => require(require.resolve("node-fetch", { paths: [path.join(__dirname, "../../app/backend")] }));
const getJson = async (url: string) => {
  const res = await fetchMod().default(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
};

const SLOTS = ["QB", "RB", "WR", "TE", "K", "DEF"] as const;

/** Pure part: league + roster + user + players dictionary -> payload. */
export function teamPayloadFrom(league: any, roster: any, user: any, players: Record<string, any>) {
  const positions: string[] = (league?.roster_positions || []).map((s: string) => String(s).toUpperCase());
  const starterSlotsByPosition: Partial<Record<(typeof SLOTS)[number], number>> = {};
  for (const p of positions) if ((SLOTS as readonly string[]).includes(p)) starterSlotsByPosition[p as (typeof SLOTS)[number]] = (starterSlotsByPosition[p as (typeof SLOTS)[number]] || 0) + 1;
  const starters: string[] = (roster.starters || []).map(String);
  return {
    leagueId: String(league.league_id),
    ownerId: String(roster.owner_id),
    rosterId: Number(roster.roster_id),
    teamName: user?.metadata?.team_name || user?.display_name || `Team ${roster.roster_id}`,
    starters,
    rosterPositions: positions,
    reserve: (roster.reserve || []).map(String),
    starterSlotsByPosition,
    players: (roster.players || [])
      .map((id: string) => {
        const pl = players[id] || {};
        return {
          playerId: String(id),
          fullName: String(pl.full_name || (pl.position === "DEF" ? `${pl.first_name ?? ""} ${pl.last_name ?? ""}` : "")).trim(),
          position: String(pl.position || "").toUpperCase(),
          team: String(pl.team || "").toUpperCase(),
          isStarter: starters.includes(String(id)),
        };
      })
      .filter((p: any) => Boolean(p.fullName)),
  };
}

export async function buildTeamPayload(leagueId: string, rosterId: number) {
  const [league, rosters, users, players] = await Promise.all([
    getJson(`https://api.sleeper.app/v1/league/${leagueId}`),
    getJson(`https://api.sleeper.app/v1/league/${leagueId}/rosters`),
    getJson(`https://api.sleeper.app/v1/league/${leagueId}/users`),
    getJson(`https://api.sleeper.app/v1/players/nfl`),
  ]);
  const roster = rosters.find((r: any) => Number(r.roster_id) === rosterId);
  if (!roster) throw new Error(`No roster ${rosterId} in league ${leagueId}`);
  const user = users.find((u: any) => u.user_id === roster.owner_id);
  return teamPayloadFrom(league, roster, user, players);
}
