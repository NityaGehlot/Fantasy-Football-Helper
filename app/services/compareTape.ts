// app/services/compareTape.ts
// Rows for the Compare screen's head-to-head ("tale of the tape"): each stat with both values,
// display text and who wins it, plus the scoreboard tally. Pure, so it's testable.

export type TapeRow = {
  key: string;
  label: string;
  one: number;
  two: number;
  oneText: string;
  twoText: string;
  /** No winner shown (status rows). */
  neutral?: boolean;
  winner: 'one' | 'two' | null;
};

export function formatStat(value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  if (Number.isInteger(n)) return String(n);
  const tenth = Math.round(n * 10) / 10;
  if (Math.abs(n - tenth) < 1e-9) return tenth.toFixed(1);
  return (Math.round(n * 100) / 100).toFixed(2);
}

const pct = (made: unknown, att: unknown) => {
  const a = Number(att) || 0;
  return a > 0 ? ((Number(made) || 0) / a) * 100 : 0;
};

function winnerOf(one: number, two: number, lowerIsBetter = false): 'one' | 'two' | null {
  if (one === two) return null;
  return (lowerIsBetter ? one < two : one > two) ? 'one' : 'two';
}

function numberRow(key: string, label: string, one: number, two: number, lowerIsBetter = false, suffix = ''): TapeRow {
  const text = (n: number) => (suffix === '%' ? `${(Math.round(n * 10) / 10).toFixed(1)}%` : formatStat(n));
  return { key, label, one, two, oneText: text(one), twoText: text(two), winner: winnerOf(one, two, lowerIsBetter) };
}

const injuryText = (v: unknown) => {
  const s = String(v ?? '').trim();
  if (!s || s.toLowerCase() === 'played') return 'Healthy';
  return s;
};

/**
 * header: [label, key][] (Games / Played / Injury Status / Fantasy Points),
 * stats: [label, key, lowerIsBetter?][] for the position; kicker adds FG% / XP rows.
 */
export function buildTape({
  header,
  stats,
  one,
  two,
  kicker = false,
}: {
  header: any[];
  stats: any[];
  one: any;
  two: any;
  kicker?: boolean;
}): TapeRow[] {
  const rows: TapeRow[] = [];
  for (const [label, key, lowerIsBetter] of [...header, ...stats]) {
    if (key === 'injury_status') {
      rows.push({ key, label, one: 0, two: 0, oneText: injuryText(one?.[key]), twoText: injuryText(two?.[key]), neutral: true, winner: null });
    } else if (key === 'played') {
      rows.push({ key, label, one: one?.played ? 1 : 0, two: two?.played ? 1 : 0, oneText: one?.played ? 'Yes' : 'No', twoText: two?.played ? 'Yes' : 'No', neutral: true, winner: null });
    } else if (key === 'completion_pct') {
      const a = Math.round(pct(one?.completions, one?.attempts) * 10) / 10;
      const b = Math.round(pct(two?.completions, two?.attempts) * 10) / 10;
      rows.push(numberRow(key, label, a, b, false, '%'));
    } else {
      const row = numberRow(key, label, Number(one?.[key]) || 0, Number(two?.[key]) || 0, !!lowerIsBetter);
      // Games played is context, not a contest: bars but no winner.
      rows.push(key === 'games' ? { ...row, winner: null } : row);
    }
    if (!kicker) continue;
    if (key === 'fantasy_points_ppr') {
      rows.push(numberRow('fg_pct', 'FG %', pct(one?.fg_made, one?.fg_att), pct(two?.fg_made, two?.fg_att), false, '%'));
    } else if (key === 'fg_att') {
      rows.push(numberRow('xp_pct', 'XP %', pct(one?.pat_made, one?.pat_att), pct(two?.pat_made, two?.pat_att), false, '%'));
    } else if (key === 'pat_made') {
      rows.push(numberRow('pat_att', 'XP Attempted', Number(one?.pat_att) || 0, Number(two?.pat_att) || 0));
    }
  }
  return rows;
}

/** Stats each player wins (games played isn't a contest), plus points per game for a season. */
export function tapeVerdict(rows: TapeRow[], singleWeek = false) {
  const contested = rows.filter(r => !r.neutral && r.key !== 'games');
  const wins = (side: 'one' | 'two') => contested.filter(r => r.winner === side).length;
  const games = rows.find(r => r.key === 'games');
  const pts = rows.find(r => r.key === 'fantasy_points_ppr');
  const ppg = (p: number | undefined, g: number | undefined) => (!singleWeek && pts && g ? (p ?? 0) / g : null);
  return {
    one: wins('one'),
    two: wins('two'),
    total: contested.length,
    ppgOne: ppg(pts?.one, games?.one),
    ppgTwo: ppg(pts?.two, games?.two),
  };
}
