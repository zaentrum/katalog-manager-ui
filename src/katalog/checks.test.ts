import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkLines, checkName, checksQuery, noChecks, readChecks, type CheckItem, type CheckRow, type ChecksPage } from './checks.ts';

const item = (id: string, fields: Partial<CheckItem> = {}): CheckItem => ({
  id, type: 'movie', title: 'Harbour Lights', year: 2014, posterUrl: null, backdropUrl: null, seasonNumber: null, episodeNumber: null, series: null, ...fields,
});
const row = (id: string, signs: CheckRow['matchCheck']['signs'] = [], viewers?: number, fields: Partial<CheckItem> = {}): CheckRow => ({
  item: item(id, fields),
  matchCheck: { signs, viewers },
});

test('a row is called by its title and year; an episode by its series and number', () => {
  assert.equal(checkName(item('a')), 'Harbour Lights (2014)');
  assert.equal(checkName(item('a', { year: null })), 'Harbour Lights');
  const episode = item('e', { type: 'episode', title: 'The Tide', year: 2019, seasonNumber: 1, episodeNumber: 4, series: { id: 'p1', title: 'Pellam Bay' } });
  assert.equal(checkName(episode), 'Pellam Bay · S01E04');
});

test('what speaks against a match, a line each, in the list’s words', () => {
  const signs: CheckRow['matchCheck']['signs'] = [
    { kind: 'LENGTH', file: 94, match: 141 },
    { kind: 'YEAR', file: 1998, match: 2014 },
    { kind: 'NAME', file: null, match: null },
  ];
  assert.deepEqual(checkLines(row('a', signs, 3)), [
    { name: 'length', value: '94 min', against: { name: 'movie', value: '141 min' } },
    { name: 'year', value: '1998', against: { name: 'movie', value: '2014' } },
    { name: 'name', value: 'differs' },
    { name: 'viewers', value: '3' },
  ]);
  assert.deepEqual(checkLines(row('s', [{ kind: 'YEAR', file: 1998, match: 2014 }], 0, { type: 'series' })), [{ name: 'year', value: '1998', against: { name: 'series', value: '2014' } }]);
  // no viewers line where none reported it, or where the catalog counts none
  assert.deepEqual(checkLines(row('b', [])), []);
  assert.deepEqual(checkLines(row('b', [], 1)), [{ name: 'viewers', value: '1' }]);
});

test('the viewers are asked only of a catalog that counts them; an older one is told apart', () => {
  assert.match(checksQuery(true), /viewers/);
  assert.doesNotMatch(checksQuery(false), /viewers/);
  assert.equal(noChecks('Cannot query field "matchChecks" on type "Query".'), true);
  assert.equal(noChecks('the database is busy'), false);
  assert.equal(noChecks(null), false);
});

/** A server of n rows that answers pages of at most 200. */
function server(n: number) {
  const asked: { first: number; after: string | null }[] = [];
  const ask = async (vars: { first: number; after: string | null }): Promise<ChecksPage> => {
    asked.push(vars);
    const from = vars.after ? Number(vars.after) : 0;
    const rows = Array.from({ length: Math.max(0, Math.min(vars.first, 200, n - from)) }, (_, i) => row(`t${from + i}`));
    const to = from + rows.length;
    return { matchChecks: { rows, total: n, nextCursor: to < n ? String(to) : null } };
  };
  return { ask, asked };
}

test('the rows shown are read a server’s page at a time, up to as many as are asked', async () => {
  for (const [n, shown, length, reads] of [[0, 10, 0, 1], [1, 10, 1, 1], [11, 10, 10, 1], [11, 20, 11, 1], [300, 210, 210, 2], [300, 400, 300, 2]] as const) {
    const s = server(n);
    const got = await readChecks(shown, s.ask);
    assert.equal(got.rows.length, length, `${n} rows, ${shown} shown`);
    assert.equal(got.total, n);
    assert.equal(s.asked.length, reads, `${n} rows, ${shown} shown`);
    assert.equal(new Set(got.rows.map((r) => r.item.id)).size, length);
  }
});

test('a server whose cursor brings no new row ends the reading', async () => {
  let reads = 0;
  const got = await readChecks(30, async () => {
    reads += 1;
    return { matchChecks: { rows: [row('same')], total: 5, nextCursor: 'again' } };
  });
  assert.equal(got.rows.length, 1);
  assert.equal(reads, 2);
});
