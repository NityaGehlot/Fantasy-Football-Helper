import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTape, tapeVerdict, formatStat } from '../app/services/compareTape';

const header = [['Games', 'games'], ['Fantasy Points', 'fantasy_points_ppr']];
const qb = [['Passing Yards', 'passing_yards'], ['Interceptions', 'passing_interceptions', true], ['Completion %', 'completion_pct']];

test('winners respect lower-is-better and games is not a contest', () => {
  const rows = buildTape({
    header, stats: qb,
    one: { games: 15, fantasy_points_ppr: 354.22, passing_yards: 3668, passing_interceptions: 14, completions: 293, attempts: 455 },
    two: { games: 13, fantasy_points_ppr: 202.34, passing_yards: 2436, passing_interceptions: 5, completions: 222, attempts: 340 },
  });
  const by = Object.fromEntries(rows.map(r => [r.key, r]));
  assert.equal(by.games.winner, null);
  assert.equal(by.passing_yards.winner, 'one');
  assert.equal(by.passing_interceptions.winner, 'two');
  assert.equal(by.completion_pct.oneText, '64.4%');
  assert.equal(by.completion_pct.winner, 'two');
  const v = tapeVerdict(rows);
  assert.deepEqual([v.one, v.two, v.total], [2, 2, 4]);
  assert.equal(v.ppgOne?.toFixed(1), '23.6');
});

test('ties have no winner; week view has no per-game average', () => {
  const rows = buildTape({ header: [['Played', 'played'], ['Injury Status', 'injury_status']], stats: [['Rush TD', 'rushing_tds']], one: { played: true, rushing_tds: 1 }, two: { played: false, rushing_tds: 1, injury_status: 'Out' } });
  assert.equal(rows.find(r => r.key === 'rushing_tds')!.winner, null);
  assert.equal(rows.find(r => r.key === 'injury_status')!.twoText, 'Out');
  assert.equal(rows.find(r => r.key === 'injury_status')!.oneText, 'Healthy');
  const v = tapeVerdict(rows, true);
  assert.equal(v.total, 1);
  assert.equal(v.ppgOne, null);
});

test('kickers get FG % and XP rows; zero attempts read 0.0%', () => {
  const rows = buildTape({
    header, kicker: true,
    stats: [['FG Made', 'fg_made'], ['FG Attempted', 'fg_att'], ['XP Made', 'pat_made']],
    one: { games: 1, fg_made: 3, fg_att: 4, pat_made: 2, pat_att: 2 },
    two: { games: 1, fg_made: 0, fg_att: 0, pat_made: 1, pat_att: 2 },
  });
  const keys = rows.map(r => r.key);
  assert.deepEqual(keys, ['games', 'fantasy_points_ppr', 'fg_pct', 'fg_made', 'fg_att', 'xp_pct', 'pat_made', 'pat_att']);
  assert.equal(rows.find(r => r.key === 'fg_pct')!.oneText, '75.0%');
  assert.equal(rows.find(r => r.key === 'fg_pct')!.twoText, '0.0%');
});

test('formatStat keeps integers whole and trims decimals', () => {
  assert.equal(formatStat(12), '12');
  assert.equal(formatStat(4.5), '4.5');
  assert.equal(formatStat(354.2199), '354.22');
  assert.equal(formatStat('x'), '0');
});
