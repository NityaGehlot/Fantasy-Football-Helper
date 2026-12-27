// app/services/externalLinks.ts
// Links out of the app: Sleeper (to make the moves the app suggests).
//
// Why links instead of doing it for you: Sleeper's public API is read-only. Changing a lineup or
// sending a trade needs Sleeper's private API and your Sleeper login token, which gives full
// access to your account and could stop working whenever Sleeper changes it, so the app never
// asks for it.

/** Your league in Sleeper (opens the Sleeper app on a phone where it's installed). */
export const sleeperLeagueUrl = (leagueId: string) => `https://sleeper.com/leagues/${encodeURIComponent(leagueId)}`;

/** Your own team page in that league in Sleeper, where you set your lineup (signed in to Sleeper). */
export const sleeperTeamUrl = (leagueId: string) => `${sleeperLeagueUrl(leagueId)}/team`;

/** Injury designations that mean a starter may not play, so the lineup is worth changing. */
const SWAP_STATUSES = new Set(['out', 'doubtful', 'questionable', 'ir', 'pup', 'sus', 'suspended', 'na']);

/** Should an injured starter get a "Change in Sleeper" button? Only before their game starts. */
export function shouldOfferSleeperSwap(injuryStatus: string | null | undefined, gameState?: string | null): boolean {
  if (!injuryStatus || !SWAP_STATUSES.has(String(injuryStatus).toLowerCase())) return false;
  return !gameState || gameState === 'pre';
}
