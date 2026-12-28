// app/backend/services/statsRows.ts
// Weekly stat rows shared by the server (statsStore) and the app's own fallback (app/services/
// weekStats), which builds the same rows from GitHub + Sleeper while the server is asleep.
// No Node-only imports here: the app bundles this file.

export const STATS_MIN_WEEK = 1;
export const STATS_MAX_WEEK = 22;
export const STATS_ROOT_URL = "https://raw.githubusercontent.com/NityaGehlot/nfl-data/main/data/Stats";

export const fileName = (week: number, season: number) =>
  `player_stats_${season}_week${String(week).padStart(2, "0")}.json`;

export const offenseUrl = (week: number, season: number) =>
  `${STATS_ROOT_URL}/${season}%20Season/${season}%20Offense/${fileName(week, season)}`;

export const defenseUrl = (week: number, season: number) =>
  `${STATS_ROOT_URL}/${season}%20Season/${season}%20Defense/${fileName(week, season)}`;

const toRows = (raw: any): any[] => (Array.isArray(raw) ? raw : (Object.values(raw ?? {}).flat() as any[]));

// Fields forced to numbers (missing -> 0), matching what the screens expect.
const OFFENSE_FIELDS = [
  "fantasy_points_ppr", "completions", "attempts", "passing_yards", "passing_tds", "passing_interceptions",
  "carries", "rushing_yards", "rushing_tds", "receptions", "targets", "receiving_yards", "receiving_tds",
  "fg_att", "fg_made", "fg_missed", "fg_made_0_19", "fg_made_20_29", "fg_made_30_39", "fg_made_40_49",
  "fg_made_50_59", "fg_made_60_", "pat_att", "pat_made",
];
const DEFENSE_FIELDS = [
  "fantasy_points_ppr", "def_tackles_solo", "def_tackles_with_assist", "def_tackles_for_loss",
  "def_tackles_for_loss_yards", "def_sacks", "def_sack_yards", "def_qb_hits", "def_fumbles_forced",
  "def_safeties", "def_tds", "def_interceptions", "def_interception_yards", "def_pass_defended",
  "fumble_recovery_opp", "fumble_recovery_yards_opp",
];

export function normalizeRows(raw: any, season: number, kind: "offense" | "defense" = "offense"): any[] {
  const fields = kind === "offense" ? OFFENSE_FIELDS : DEFENSE_FIELDS;
  return toRows(raw).map((row: any) => {
    const out: any = { ...row, week: Number(String(row.week).trim()) };
    // Rows for players who didn't play have season: null in the source files.
    out.season = Number(row.season) || season;
    for (const field of fields) out[field] = Number(row[field]) || 0;
    return out;
  });
}

/** Teams in a week file whose game isn't in it yet: every row for the team says game_played false. */
export function teamsMissingGames(rows: any[]): Set<string> {
  const seen = new Set<string>();
  const played = new Set<string>();
  for (const r of rows ?? []) {
    if (String(r?.player_id ?? "").startsWith("DEF_")) continue;
    const team = String(r?.team ?? "").toUpperCase();
    if (!team) continue;
    seen.add(team);
    if (r?.game_played === true || String(r?.game_played).toLowerCase() === "true") played.add(team);
  }
  return new Set([...seen].filter(t => !played.has(t)));
}

/** Rows of the missing teams take Sleeper's stats (keeping the file's injury fields). */
export function fillUnfinishedGames(offense: any[], sleeperRows: any[], missing: Set<string>): any[] {
  const byId = new Map(sleeperRows.filter(r => r.position !== "DEF").map(r => [String(r.player_id), r]));
  const keep = ["injury_status", "practice_status", "primary_injury", "secondary_injury", "practice_primary_injury", "practice_secondary_injury", "headshot_url", "opponent_team"];
  return offense.map(row => {
    if (!missing.has(String(row?.team ?? "").toUpperCase())) return row;
    const live = byId.get(String(row.player_id));
    if (!live) return row;
    const out: any = { ...row, ...live };
    for (const k of keep) if (row[k]) out[k] = row[k];
    return out;
  });
}

/** Only weeks that have started can have stats: skip Sleeper for future weeks and seasons. */
export function weekHasStartedFor(state: any, week: number, season: number): boolean {
  const current = Number(state?.season);
  if (!current) return false;
  if (season !== current) return season < current;
  const type = String(state?.season_type ?? "").toLowerCase();
  if (type === "pre") return false;
  if (type !== "regular") return true;
  return week <= (Number(state?.week) || 0);
}

const num = (v: unknown) => Number(v) || 0;

/** One Sleeper stat line (from /stats/nfl/{season}/{week}) in nfl-data's row format. */
export function sleeperLineToRow(line: any, season: number, week: number, gsisById: Record<string, string> = {}): any | null {
  const s = line?.stats ?? {};
  const position = String(line?.player?.position ?? "").toUpperCase();
  const team = String(line?.team ?? line?.player?.team ?? "").toUpperCase();
  if (!["QB", "RB", "WR", "TE", "K", "DEF"].includes(position)) return null;
  // Sleeper lists everyone on a roster; only keep players who actually got into the game.
  if (!num(s.gp) && !num(s.gms_active) && !num(s.pts_ppr)) return null;
  const base = {
    season,
    week,
    position,
    team,
    opponent_team: String(line?.opponent ?? "").toUpperCase(),
    headshot_url: "",
    fantasy_points_ppr: num(s.pts_ppr),
    game_played: true,
    team_status: "played",
    injury_status: "ACTIVE",
    practice_status: "",
    primary_injury: "",
    secondary_injury: "",
    practice_primary_injury: "",
    practice_secondary_injury: "",
    source: "sleeper",
  };
  if (position === "DEF") {
    return {
      ...base,
      player_id: `DEF_${team}`,
      player_name: `${team} DEF`,
      def_sacks: num(s.sack),
      def_fumbles_forced: num(s.ff),
      def_safeties: num(s.safe),
      def_tds: num(s.def_td) + num(s.def_st_td),
      def_interceptions: num(s.int),
      fumble_recovery_opp: num(s.fum_rec),
      points_allowed: num(s.pts_allow),
      yards_allowed: num(s.yds_allow),
    };
  }
  const name = [line?.player?.first_name, line?.player?.last_name].filter(Boolean).join(" ");
  const fgAtt = num(s.fga);
  const fgMade = num(s.fgm);
  return {
    ...base,
    player_id: gsisById[String(line?.player_id)] || String(line?.player_id),
    sleeper_id: String(line?.player_id),
    player_name: name,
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
    fg_pct: fgAtt ? fgMade / fgAtt : 0,
    fg_made_0_19: num(s.fgm_0_19),
    fg_made_20_29: num(s.fgm_20_29),
    fg_made_30_39: num(s.fgm_30_39),
    fg_made_40_49: num(s.fgm_40_49),
    fg_made_50_59: num(s.fgm_50_59) || (num(s.fgm_60p) ? 0 : num(s.fgm_50p)),
    fg_made_60_: num(s.fgm_60p),
    pat_att: num(s.xpa),
    pat_made: num(s.xpm),
    pat_missed: Math.max(0, num(s.xpa) - num(s.xpm)),
  };
}

/** Sleeper stat lines -> rows, keeping nfl-data's GSIS ids so rows join the same way. */
export function sleeperLinesToRows(lines: any[], players: Record<string, any> | null | undefined, season: number, week: number): any[] {
  const gsisById: Record<string, string> = {};
  for (const [id, p] of Object.entries(players ?? {})) if ((p as any)?.gsis_id) gsisById[id] = String((p as any).gsis_id).trim();
  return (lines ?? []).flatMap(l => {
    const row = sleeperLineToRow(l, season, week, gsisById);
    return row ? [row] : [];
  });
}

/**
 * One week's rows from nfl-data's files (null = not published yet), filling games the files
 * don't have yet from Sleeper. `loadSleeper` is only called when something is missing.
 */
export async function combineWeekRows(
  offense: any[] | null,
  defense: any[] | null,
  loadSleeper: () => Promise<any[]>
): Promise<any[]> {
  if (offense) {
    // A file saved before the week's late games ended lists those teams with zeros: fill them from Sleeper.
    const missing = teamsMissingGames(offense);
    if (!missing.size) return [...offense, ...(defense ?? [])];
    const fromSleeper = await loadSleeper().catch(() => [] as any[]);
    // Team defenses of those games also come from Sleeper (the file's rows are zeros).
    const liveDefs = new Map(
      fromSleeper.filter(r => r.position === "DEF" && missing.has(String(r.team).toUpperCase())).map(r => [String(r.player_id), r])
    );
    const defs = (defense ?? []).map(r => liveDefs.get(String(r.player_id)) ?? r);
    for (const [id, r] of liveDefs) if (!defs.some(d => String(d.player_id) === id)) defs.push(r);
    return [...fillUnfinishedGames(offense, fromSleeper, missing), ...defs];
  }
  // nfl-data publishes a week's offense file once games are played, so the week in progress
  // would show no stats at all. Fill it from Sleeper's stat lines.
  const fromSleeper = await loadSleeper().catch(() => [] as any[]);
  // Sleeper's team defense rows replace nfl-data's placeholder ones (all zeros until published).
  const sleeperDefs = new Set(fromSleeper.filter(r => r.position === "DEF").map(r => r.player_id));
  return [...fromSleeper, ...(defense ?? []).filter(r => !sleeperDefs.has(String(r.player_id)))];
}

/** Rows with live (Sleeper) stats in them change during games: cache those briefly. */
export const weekRowsTtl = (rows: any[], minute: number): number =>
  !rows.length || rows.some(r => r?.source === "sleeper") ? 2 * minute : 30 * minute;
