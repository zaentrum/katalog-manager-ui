import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_SCANS_SORT,
  NO_SCANS_FILTER,
  SCAN_SORTS,
  effectiveScansFilter,
  noScans,
  scanModeText,
  scanState,
  scansFilterOf,
  scansFiltered,
  scansParamsOf,
  scansSortOf,
  scansStarted,
  scansVariables,
} from './scans.ts';

// K.C21: the view scans, without a DOM.

const of = (q: string) => new URLSearchParams(q);
// a GraphQL answer's error, as the fetcher throws it
const refused = (message: string, code?: string) => Object.assign(new Error(message), { errors: [{ message, extensions: code ? { code } : {} }] });

test('K.C21: the address holds each filter and the sort, a default left out, and reads them back', () => {
  assert.equal(String(scansParamsOf(NO_SCANS_FILTER)), '');
  assert.equal(String(scansParamsOf(NO_SCANS_FILTER, DEFAULT_SCANS_SORT)), '');
  const f = { library: 'shows', by: 'watch', state: 'failed', changes: '1' };
  const q = String(scansParamsOf(f, { sort: 'passed', dir: 'asc' }));
  assert.equal(q, 'library=shows&by=watch&state=failed&changes=1&sort=passed&dir=asc');
  assert.deepEqual(scansFilterOf(of(q)), f);
  assert.deepEqual(scansSortOf(of(q)), { sort: 'passed', dir: 'asc' });
  for (const sort of SCAN_SORTS) assert.equal(scansSortOf(of(`sort=${sort}`)).sort, sort);
});

test('K.C21: a value a filter or the sort doesn’t have is all, or the newest first', () => {
  const q = of('by=robot&state=paused&changes=yes&sort=files&dir=sideways');
  assert.deepEqual(scansFilterOf(q), NO_SCANS_FILTER);
  assert.deepEqual(scansSortOf(q), DEFAULT_SCANS_SORT);
  assert.deepEqual(scansFilterOf(of('by=toString&state=constructor')), NO_SCANS_FILTER);
  assert.equal(scansFiltered(scansFilterOf(q)), false);
  assert.equal(scansFiltered({ ...NO_SCANS_FILTER, changes: '1' }), true);
});

test('K.C21: a library the catalog doesn’t have is all; while the libraries are not read it is kept', () => {
  const f = { ...NO_SCANS_FILTER, library: 'nowhere', state: 'done' };
  assert.deepEqual(effectiveScansFilter(f, [{ id: 'movies' }]), { ...f, library: '' });
  assert.deepEqual(effectiveScansFilter(f, null), f);
  assert.equal(effectiveScansFilter({ ...f, library: 'movies' }, [{ id: 'movies' }]).library, 'movies');
});

test('K.C21: the filters and the sort as scans takes them, null for a filter that keeps every scan', () => {
  assert.deepEqual(scansVariables(NO_SCANS_FILTER, DEFAULT_SCANS_SORT), {
    library: null, by: null, state: null, changes: null, sort: 'WHEN', descending: true,
  });
  assert.deepEqual(scansVariables({ library: 'm', by: 'admin', state: 'running', changes: '1' }, { sort: 'took', dir: 'asc' }), {
    library: 'm', by: 'ADMIN', state: 'RUNNING', changes: true, sort: 'TOOK', descending: false,
  });
  assert.deepEqual(
    ['schedule', 'watch'].map((by) => scansVariables({ ...NO_SCANS_FILTER, by }, DEFAULT_SCANS_SORT).by),
    ['SCHEDULE', 'WATCH'],
  );
  assert.deepEqual(
    ['done', 'failed'].map((state) => scansVariables({ ...NO_SCANS_FILTER, state }, DEFAULT_SCANS_SORT).state),
    ['DONE', 'FAILED'],
  );
  assert.deepEqual(
    SCAN_SORTS.map((sort) => scansVariables(NO_SCANS_FILTER, { sort, dir: 'desc' }).sort),
    ['WHEN', 'ADDED', 'CHANGED', 'GONE', 'PASSED', 'TOOK'],
  );
});

test('K.C21: a katalog-manager without the list of scans, and a catalog older than it, are told from a failure', () => {
  for (const message of ['Cannot query field "scans" on type "Query".', 'Unknown type "ScanStarter".', 'Unknown type "ScanState".', 'Unknown type "ScanSort".']) {
    assert.equal(noScans(refused(message)), true, message);
  }
  assert.equal(noScans(refused('the catalog’s database is older than this list', 'UNAVAILABLE')), true);
  assert.equal(noScans(refused('after is a cursor of another order', 'BAD_CURSOR')), false);
  assert.equal(noScans(new Error('katalog-manager answered 502')), false);
  assert.equal(noScans(refused('Cannot query field "libraries" on type "Query".')), false);
});

test('K.C21: a running scan is information, a done one neutral, a failed one an error', () => {
  assert.deepEqual(['running', 'done', 'failed', 'other'].map(scanState), ['information', 'neutral', 'error', 'neutral']);
});

test('K.C21: when a library is scanned, its interval in the largest unit that divides it', () => {
  assert.equal(scanModeText('WATCH', 60), 'when files change');
  assert.equal(scanModeText('MANUAL', 60), 'only by hand');
  assert.deepEqual(
    [1, 30, 60, 90, 360, 1440, 2880, 1500].map((m) => scanModeText('SCHEDULE', m)),
    ['every minute', 'every 30 minutes', 'every hour', 'every 90 minutes', 'every 6 hours', 'every day', 'every 2 days', 'every 25 hours'],
  );
  assert.equal(scanModeText('SCHEDULE', 0), null);
  assert.equal(scanModeText('SOMETIMES', 60), null);
});

test('K.C21: the toast counts the scans, one without a number', () => {
  assert.equal(scansStarted(1), 'scan started');
  assert.equal(scansStarted(3), '3 scans started');
});
