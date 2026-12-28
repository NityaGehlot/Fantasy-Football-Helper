// app/services/leagueMoves.ts
// League activity: completed trades, waiver claims and free-agent moves by every manager in the
// league (last two weeks), newest first. Built in the browser from Sleeper's public data, so it
// works without the FF Helper backend.

import { describeMoves } from '../backend/services/leagueMoves';
import { getLeagueUsers, getNFLState, getPlayersFromGithub, getRosters, getTransactions } from './sleeperAPI';

export type { LeagueMove, MoveSide, MovePlayer } from '../backend/services/leagueMoves';
import type { LeagueMove } from '../backend/services/leagueMoves';

export type LeagueMovesDeps = {
  getNFLState: () => Promise<any>;
  getLeagueUsers: (leagueId: string) => Promise<any[]>;
  getRosters: (leagueId: string) => Promise<any[]>;
  getPlayers: () => Promise<Record<string, any>>;
  getTransactions: (leagueId: string, week: number) => Promise<any[]>;
};

const defaultDeps: LeagueMovesDeps = {
  getNFLState,
  getLeagueUsers: id => getLeagueUsers(id) as Promise<any[]>,
  getRosters: id => getRosters(id) as Promise<any[]>,
  getPlayers: getPlayersFromGithub,
  getTransactions,
};

export async function fetchLeagueMoves(leagueId: string, rosterId?: number | null, deps: LeagueMovesDeps = defaultDeps): Promise<LeagueMove[]> {
  const [state, users, rosters, players] = await Promise.all([
    deps.getNFLState().catch(() => null),
    deps.getLeagueUsers(leagueId).catch(() => []),
    deps.getRosters(leagueId).catch(() => []),
    deps.getPlayers().catch(() => ({} as Record<string, any>)),
  ]);
  const week = Number(state?.week) || 1;
  const weeks = [week - 1, week].filter(w => w >= 1);
  const transactions = (await Promise.all(weeks.map(w => deps.getTransactions(leagueId, w).catch(() => [])))).flat();
  const userById = new Map<string, any>((users ?? []).map((u: any) => [String(u.user_id), u]));
  const teamNames: Record<number, string> = {};
  for (const r of rosters ?? []) {
    const u = userById.get(String(r.owner_id));
    teamNames[Number(r.roster_id)] = String(u?.metadata?.team_name || u?.display_name || `Team ${r.roster_id}`);
  }
  return describeMoves(transactions, teamNames, players, rosterId ?? null).slice(0, 40);
}

export const MOVE_LABELS: Record<LeagueMove['type'], string> = {
  trade: 'Trade',
  waiver: 'Waiver claim',
  free_agent: 'Free agent',
  commissioner: 'Commissioner',
};

/** Moves by other managers made in the last `hours` (for notifications). */
export function recentMovesByOthers(moves: LeagueMove[], now = Date.now(), hours = 24): LeagueMove[] {
  return moves.filter(m => !m.involvesYou && m.at > 0 && now - m.at <= hours * 3_600_000);
}
