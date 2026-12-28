// app/services/standings.ts
// League standings from Sleeper rosters (wins, points for/against, max points, streak), the
// playoff line from league settings, and a simple power ranking that weighs record and scoring.

const pts = (whole: unknown, dec: unknown) => (Number(whole) || 0) + (Number(dec) || 0) / 100;

export type StandingRow = {
  rosterId: number;
  ownerId: string;
  name: string;
  avatar: string | null;
  rank: number;
  wins: number;
  losses: number;
  ties: number;
  pf: number;
  pa: number;
  maxPf: number;
  /** Points scored / most points possible, 0–100; null before any games */
  efficiency: number | null;
  streak: string | null; // e.g. "3W"
  recent: string; // last results, oldest first, e.g. "WWLW"
  inPlayoffs: boolean;
  powerRank: number;
};

export function buildStandings(rosters: any[], users: any[], playoffTeams = 0): StandingRow[] {
  const userById = new Map((users ?? []).map((u: any) => [String(u.user_id), u]));
  const rows = (rosters ?? []).map((r: any) => {
    const s = r?.settings ?? {};
    const u: any = userById.get(String(r.owner_id));
    const pf = pts(s.fpts, s.fpts_decimal);
    const maxPf = pts(s.ppts, s.ppts_decimal);
    const record = String(r?.metadata?.record ?? '').toUpperCase().replace(/[^WLT]/g, '');
    return {
      rosterId: Number(r.roster_id),
      ownerId: String(r.owner_id ?? ''),
      name: u?.metadata?.team_name || u?.display_name || `Team ${r.roster_id}`,
      avatar: u?.avatar ? `https://sleepercdn.com/avatars/thumbs/${u.avatar}` : null,
      wins: Number(s.wins) || 0,
      losses: Number(s.losses) || 0,
      ties: Number(s.ties) || 0,
      pf: Math.round(pf * 100) / 100,
      pa: Math.round(pts(s.fpts_against, s.fpts_against_decimal) * 100) / 100,
      maxPf: Math.round(maxPf * 100) / 100,
      efficiency: maxPf > 0 ? Math.round((pf / maxPf) * 1000) / 10 : null,
      streak: r?.metadata?.streak ? String(r.metadata.streak) : null,
      recent: record.slice(-5),
      rank: 0,
      inPlayoffs: false,
      powerRank: 0,
    };
  });
  const winPct = (x: StandingRow) => {
    const g = x.wins + x.losses + x.ties;
    return g ? (x.wins + x.ties / 2) / g : 0;
  };
  rows.sort((a, b) => winPct(b) - winPct(a) || b.pf - a.pf);
  rows.forEach((x, i) => {
    x.rank = i + 1;
    x.inPlayoffs = playoffTeams > 0 && i < playoffTeams;
  });
  // Power: 60% record, 40% scoring (points for, relative to the league's best).
  const topPf = Math.max(1, ...rows.map(x => x.pf));
  const power = new Map(rows.map(x => [x.rosterId, 0.6 * winPct(x) + 0.4 * (x.pf / topPf)]));
  [...rows]
    .sort((a, b) => (power.get(b.rosterId)! - power.get(a.rosterId)!) || b.pf - a.pf)
    .forEach((x, i) => (x.powerRank = i + 1));
  return rows;
}

/** Games behind the last playoff spot (0 when in it or tied with it). */
export function gamesBack(row: StandingRow, rows: StandingRow[], playoffTeams: number): number {
  const cut = rows[playoffTeams - 1];
  if (!cut || row.rank <= playoffTeams) return 0;
  return Math.max(0, ((cut.wins - row.wins) + (row.losses - cut.losses)) / 2);
}
