// app/services/weekFill.ts
// nfl-data's weekly files can be saved before every game of the week is over. Players in those
// late games are listed with game_played: false and zero stats. These helpers spot those teams
// and fill their rows from Sleeper's stat lines.

const num = (v: unknown) => Number(v) || 0;

/** Teams in a week file whose game isn't in it yet: every row for the team says game_played false. */
export function teamsMissingGames(rows: any[]): Set<string> {
  const seen = new Set<string>();
  const played = new Set<string>();
  for (const r of rows ?? []) {
    if (String(r?.player_id ?? '').startsWith('DEF_')) continue;
    const team = String(r?.team ?? '').toUpperCase();
    if (!team) continue;
    seen.add(team);
    if (r?.game_played === true || String(r?.game_played).toLowerCase() === 'true') played.add(team);
  }
  return new Set([...seen].filter(t => !played.has(t)));
}

/** A Sleeper stats object (pts_ppr, pass_yd, ...) as nfl-data row fields, or null if no game. */
export function sleeperStatsToRow(s: any): Record<string, any> | null {
  if (!s || (!num(s.gp) && !num(s.gms_active) && !num(s.pts_ppr))) return null;
  const fgAtt = num(s.fga);
  const fgMade = num(s.fgm);
  return {
    game_played: true,
    team_status: 'played',
    fantasy_points_ppr: num(s.pts_ppr),
    snap_count: num(s.off_snp),
    completions: num(s.pass_cmp),
    attempts: num(s.pass_att),
    passing_yards: num(s.pass_yd),
    passing_tds: num(s.pass_td),
    passing_interceptions: num(s.pass_int),
    carries: num(s.rush_att),
    rushing_yards: num(s.rush_yd),
    rushing_tds: num(s.rush_td),
    receptions: num(s.rec),
    targets: num(s.rec_tgt),
    receiving_yards: num(s.rec_yd),
    receiving_tds: num(s.rec_td),
    fumbles: num(s.fum_lost),
    fg_att: fgAtt,
    fg_made: fgMade,
    fg_missed: Math.max(0, fgAtt - fgMade),
    fg_made_0_19: num(s.fgm_0_19),
    fg_made_20_29: num(s.fgm_20_29),
    fg_made_30_39: num(s.fgm_30_39),
    fg_made_40_49: num(s.fgm_40_49),
    fg_made_50_59: num(s.fgm_50_59) || (num(s.fgm_60p) ? 0 : num(s.fgm_50p)),
    fg_made_60_: num(s.fgm_60p),
    pat_att: num(s.xpa),
    pat_made: num(s.xpm),
  };
}

/** The file row with Sleeper's stats laid over it; injury and practice fields stay from the file. */
export function fillRowFromSleeper(fileRow: any, sleeperStats: any): any {
  const stats = sleeperStatsToRow(sleeperStats);
  if (!stats) return fileRow;
  return { ...fileRow, ...stats, source: 'sleeper' };
}
