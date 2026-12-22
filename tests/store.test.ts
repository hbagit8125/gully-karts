import { expect, it } from 'vitest';
import type { ResultRow, Results } from '../src/net/protocol';
import { rivalry, winners } from '../src/ui/store';

const row = (pid: string, score: number, team: 0 | 1, bot = false): ResultRow => ({ slot: 0, pid, name: pid, bot, team, score, smashes: score, deaths: 0, points: 0 });
const match = (mode: Results['mode'], rows: ResultRow[]): Results => ({ id: 'x', at: 0, mode, arena: 'gully', round: 1, rounds: 1, rows, grudges: [] });

it('a team win counts for everyone on the team, and a draw for nobody', () => {
  expect(winners(match('team', [row('a', 5, 0), row('', 4, 0, true), row('b', 1, 0), row('c', 6, 1)]))).toEqual(['a', 'b']);
  expect(winners(match('team', [row('a', 5, 0), row('c', 5, 1)]))).toEqual([]);
});
it('when a bot wins, no person gets the win', () => {
  const m = match('ffa', [row('', 9, 0, true), row('a', 5, 0), row('b', 1, 1)]);
  const { table } = rivalry([{ ...m, rows: m.rows.filter((r) => !r.bot), won: winners(m) }]);
  expect(table.map((r) => r.wins)).toEqual([0, 0]);
});
