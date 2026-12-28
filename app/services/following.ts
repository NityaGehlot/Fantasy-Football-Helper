// app/services/following.ts
// Organizes the players and teams you follow (pure, no storage or network) for the Following
// screen. Players are grouped by what you can do with them in your league:
//   on your team -> manage them; free agents -> pickup ideas; on other teams -> trade targets.
// Without a league, everyone is in one "Following" group.

import type { Ownership } from './leagueOwnership';

export type FollowedPlayer = {
  id: string;
  name: string;
  position: string;
  team: string;
  // This week's Sleeper projection (null = not projected / no file yet)
  projection: number | null;
  // Short injury tag, like Q / D / O / IR (empty when healthy)
  injury: string;
  owner?: Ownership;
};

export type FollowGroup = { key: 'mine' | 'free' | 'others' | 'all'; title: string; hint: string; players: FollowedPlayer[] };

export const FOLLOW_POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB'] as const;

// Individual defensive players come in many listed positions; follow and filter them in three groups.
const DEFENSE_GROUPS: Record<string, 'DL' | 'LB' | 'DB'> = {
  DL: 'DL', DE: 'DL', DT: 'DL', NT: 'DL', EDGE: 'DL',
  LB: 'LB', OLB: 'LB', ILB: 'LB', MLB: 'LB',
  DB: 'DB', CB: 'DB', S: 'DB', SS: 'DB', FS: 'DB',
};
/** A listed position as one of FOLLOW_POSITIONS where it maps (DE → DL, CB → DB); else unchanged. */
export function positionGroup(pos: string): string {
  return DEFENSE_GROUPS[pos] ?? pos;
}

const INJURY_TAGS: Record<string, string> = {
  QUESTIONABLE: 'Q', DOUBTFUL: 'D', OUT: 'O', IR: 'IR', 'INJURED RESERVE': 'IR', PUP: 'PUP', SUSPENDED: 'SUS', SUS: 'SUS', NA: 'NA',
};

export function injuryTag(status: unknown): string {
  const s = String(status ?? '').trim().toUpperCase();
  return INJURY_TAGS[s] ?? '';
}

export function positionOf(p: any): string {
  return String(p?.position_for_FFHelper || p?.position || p?.position_listed_on_sleeper || '').toUpperCase().trim();
}

/**
 * Followed players as rows, grouped and sorted (highest projection first, then name).
 * `ownership` is null when no league is open. `position` filters to one position ('ALL' = no filter).
 */
export function groupFollowing(
  playerIds: string[],
  players: Record<string, any>,
  ownership: Map<string, Ownership> | null,
  projections: Record<string, number | null>,
  position: string = 'ALL'
): FollowGroup[] {
  const rows: FollowedPlayer[] = playerIds.flatMap(id => {
    const p = players[id];
    const pos = positionOf(p);
    if (position !== 'ALL' && positionGroup(pos) !== position) return [];
    return [
      {
        id,
        name: String(p?.full_name || [p?.first_name, p?.last_name].filter(Boolean).join(' ') || (pos === 'DEF' ? `${id} DEF` : id)),
        position: pos,
        team: String(p?.team || (pos === 'DEF' ? id : 'FA')).toUpperCase(),
        projection: projections[id] ?? null,
        injury: injuryTag(p?.injury_status),
        owner: ownership?.get(id),
      },
    ];
  });
  const sort = (list: FollowedPlayer[]) =>
    list.sort((a, b) => (b.projection ?? -1) - (a.projection ?? -1) || a.name.localeCompare(b.name));
  if (!ownership) return rows.length ? [{ key: 'all', title: 'Following', hint: '', players: sort(rows) }] : [];
  const groups: FollowGroup[] = [
    { key: 'mine', title: 'On your team', hint: 'Players you can start this week', players: sort(rows.filter(r => r.owner?.mine)) },
    { key: 'free', title: 'Free agents', hint: 'Pickup ideas: nobody in your league has them', players: sort(rows.filter(r => !r.owner)) },
    { key: 'others', title: 'On other teams', hint: 'Trade targets', players: sort(rows.filter(r => r.owner && !r.owner.mine)) },
  ];
  return groups.filter(g => g.players.length > 0);
}

// ---------- Team names and colors (for the team picker) ----------

/** City, nickname and main color for each NFL team. */
export const NFL_TEAM_INFO: Record<string, { city: string; name: string; color: string }> = {
  ARI: { city: 'Arizona', name: 'Cardinals', color: '#97233F' },
  ATL: { city: 'Atlanta', name: 'Falcons', color: '#A71930' },
  BAL: { city: 'Baltimore', name: 'Ravens', color: '#241773' },
  BUF: { city: 'Buffalo', name: 'Bills', color: '#00338D' },
  CAR: { city: 'Carolina', name: 'Panthers', color: '#0085CA' },
  CHI: { city: 'Chicago', name: 'Bears', color: '#0B162A' },
  CIN: { city: 'Cincinnati', name: 'Bengals', color: '#FB4F14' },
  CLE: { city: 'Cleveland', name: 'Browns', color: '#311D00' },
  DAL: { city: 'Dallas', name: 'Cowboys', color: '#003594' },
  DEN: { city: 'Denver', name: 'Broncos', color: '#FB4F14' },
  DET: { city: 'Detroit', name: 'Lions', color: '#0076B6' },
  GB: { city: 'Green Bay', name: 'Packers', color: '#203731' },
  HOU: { city: 'Houston', name: 'Texans', color: '#03202F' },
  IND: { city: 'Indianapolis', name: 'Colts', color: '#002C5F' },
  JAX: { city: 'Jacksonville', name: 'Jaguars', color: '#006778' },
  KC: { city: 'Kansas City', name: 'Chiefs', color: '#E31837' },
  LAC: { city: 'Los Angeles', name: 'Chargers', color: '#0080C6' },
  LAR: { city: 'Los Angeles', name: 'Rams', color: '#003594' },
  LV: { city: 'Las Vegas', name: 'Raiders', color: '#000000' },
  MIA: { city: 'Miami', name: 'Dolphins', color: '#008E97' },
  MIN: { city: 'Minnesota', name: 'Vikings', color: '#4F2683' },
  NE: { city: 'New England', name: 'Patriots', color: '#002244' },
  NO: { city: 'New Orleans', name: 'Saints', color: '#D3BC8D' },
  NYG: { city: 'New York', name: 'Giants', color: '#0B2265' },
  NYJ: { city: 'New York', name: 'Jets', color: '#125740' },
  PHI: { city: 'Philadelphia', name: 'Eagles', color: '#004C54' },
  PIT: { city: 'Pittsburgh', name: 'Steelers', color: '#FFB612' },
  SEA: { city: 'Seattle', name: 'Seahawks', color: '#002244' },
  SF: { city: 'San Francisco', name: '49ers', color: '#AA0000' },
  TB: { city: 'Tampa Bay', name: 'Buccaneers', color: '#D50A0A' },
  TEN: { city: 'Tennessee', name: 'Titans', color: '#4B92DB' },
  WAS: { city: 'Washington', name: 'Commanders', color: '#5A1414' },
};

export const teamLogoUrl = (team: string) => `https://static.www.nfl.com/t_q-best/league/api/clubs/logos/${team.trim().toUpperCase()}`;

// ---------- Team picker layout ----------

/** The eight divisions, four teams each, in the order fans read them. */
export const NFL_DIVISIONS: { name: string; teams: string[] }[] = [
  { name: 'AFC East', teams: ['BUF', 'MIA', 'NE', 'NYJ'] },
  { name: 'AFC North', teams: ['BAL', 'CIN', 'CLE', 'PIT'] },
  { name: 'AFC South', teams: ['HOU', 'IND', 'JAX', 'TEN'] },
  { name: 'AFC West', teams: ['DEN', 'KC', 'LV', 'LAC'] },
  { name: 'NFC East', teams: ['DAL', 'NYG', 'PHI', 'WAS'] },
  { name: 'NFC North', teams: ['CHI', 'DET', 'GB', 'MIN'] },
  { name: 'NFC South', teams: ['ATL', 'CAR', 'NO', 'TB'] },
  { name: 'NFC West', teams: ['ARI', 'LAR', 'SF', 'SEA'] },
];

/** Split into rows of `size`, padding the last row with nulls so every tile is the same width. */
export function rowsOf<T>(items: T[], size: number): (T | null)[][] {
  const rows: (T | null)[][] = [];
  for (let i = 0; i < items.length; i += size) {
    const row: (T | null)[] = items.slice(i, i + size);
    while (row.length < size) row.push(null);
    rows.push(row);
  }
  return rows;
}

/** A team's main color, or `fallback` for free agents and unknown teams. */
export function teamColor(team: string | null | undefined, fallback: string): string {
  return NFL_TEAM_INFO[String(team || '').toUpperCase()]?.color ?? fallback;
}

/** Whether text on a team-color fill should be light or dark (relative luminance). */
export function textOn(hex: string): 'light' | 'dark' {
  const n = parseInt(hex.replace('#', ''), 16);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.35 ? 'dark' : 'light';
}

// ---------- Search players to follow ----------

export type FollowSearchResult = { id: string; name: string; position: string; team: string };

/** Fantasy-relevant players (team defenses and individual defenders too) matching `query`, best-known first. */
export function searchPlayersToFollow(players: Record<string, any>, query: string, limit = 8): FollowSearchResult[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const positions = new Set<string>(FOLLOW_POSITIONS);
  const hits: { r: FollowSearchResult; score: number; rank: number }[] = [];
  for (const [id, p] of Object.entries(players)) {
    const pos = positionOf(p);
    if (!positions.has(positionGroup(pos))) continue;
    const team = String(p?.team ?? '').toUpperCase();
    if (!team) continue;
    const info = pos === 'DEF' ? NFL_TEAM_INFO[team] : undefined;
    const name =
      pos === 'DEF'
        ? info ? `${info.city} ${info.name}` : `${team} DEF`
        : String(p?.full_name || [p?.first_name, p?.last_name].filter(Boolean).join(' '));
    if (!name) continue;
    const lower = name.toLowerCase();
    const words = lower.split(/\s+/);
    let score = -1;
    if (lower === q || words.some(w => w === q)) score = 0; // a whole name or word ("smith")
    else if (lower.startsWith(q) || words.some(w => w.startsWith(q))) score = 1; // a prefix ("smi")
    else if (pos === 'DEF' && team.toLowerCase() === q) score = 0;
    else if (lower.includes(q)) score = 2;
    if (score < 0) continue;
    const rank = Number(p?.search_rank);
    hits.push({ r: { id, name, position: pos, team }, score, rank: Number.isFinite(rank) ? rank : 9_999_999 });
  }
  return hits
    .sort((a, b) => a.score - b.score || a.rank - b.rank || a.r.name.localeCompare(b.r.name))
    .slice(0, limit)
    .map(h => h.r);
}
