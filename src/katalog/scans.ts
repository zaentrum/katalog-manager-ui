// The view scans (section Scans): its filters and sort in the address, what it
// asks katalog-manager, and what a row says. No React, no DOM, so `npm test`
// runs it under node as it is.
import type { SortDir } from '../lib/apps.ts';
import { codeOf } from '../lib/errors.ts';
import { fmtCount } from './numbers.ts';
import { SCANS_WORDS as W, TOASTS } from './words.ts';

/** A scan as a row. An older katalog-manager says nothing of its library, what
 *  started it, what it added or how long it took, and counts the files it saw
 *  and the titles it made and touched instead. */
export interface ScanRow {
  id: string;
  status: string;
  startedAt: string | null;
  errorMessage: string | null;
  library?: { id: string; name: string } | null;
  scope?: string | null;
  startedBy?: string | null;
  added?: number | null;
  changed?: number | null;
  gone?: number | null;
  passedOver?: number | null;
  took?: string | null;
  filesSeen?: number | null;
  itemsInserted?: number | null;
  itemsUpdated?: number | null;
}

// ---- the address: every filter that is set and the sort, a default left out

export interface ScansFilter {
  library: string;
  by: string;
  state: string;
  changes: string;
}

export const NO_SCANS_FILTER: Readonly<ScansFilter> = { library: '', by: '', state: '', changes: '' };

export const SCAN_SORTS = ['when', 'added', 'changed', 'gone', 'passed', 'took'] as const;
export type ScanSortKey = (typeof SCAN_SORTS)[number];
export interface ScansSort {
  sort: ScanSortKey;
  dir: SortDir;
}

/** Every column sorts the newest, the most and the longest first. */
export const DEFAULT_SCANS_SORT: Readonly<ScansSort> = { sort: 'when', dir: 'desc' };

const BY: Record<string, string> = { admin: 'ADMIN', schedule: 'SCHEDULE', watch: 'WATCH' };
const STATE: Record<string, string> = { running: 'RUNNING', done: 'DONE', failed: 'FAILED' };
const SORT: Record<ScanSortKey, string> = { when: 'WHEN', added: 'ADDED', changed: 'CHANGED', gone: 'GONE', passed: 'PASSED', took: 'TOOK' };

const one = (params: URLSearchParams, name: string, values: Record<string, string>): string => {
  const v = params.get(name) ?? '';
  return Object.hasOwn(values, v) ? v : '';
};

/** The filters of the address; a value a filter doesn't have is all. The
 *  libraries there are, the server says (effectiveScansFilter). */
export function scansFilterOf(params: URLSearchParams): ScansFilter {
  return {
    library: params.get('library') ?? '',
    by: one(params, 'by', BY),
    state: one(params, 'state', STATE),
    changes: params.get('changes') === '1' ? '1' : '',
  };
}

export function scansSortOf(params: URLSearchParams): ScansSort {
  const sort = SCAN_SORTS.find((s) => s === params.get('sort')) ?? DEFAULT_SCANS_SORT.sort;
  return { sort, dir: params.get('dir') === 'asc' ? 'asc' : 'desc' };
}

export function scansParamsOf(f: ScansFilter, s: ScansSort = DEFAULT_SCANS_SORT): URLSearchParams {
  const p = new URLSearchParams();
  for (const name of ['library', 'by', 'state', 'changes'] as const) if (f[name]) p.set(name, f[name]);
  if (s.sort !== DEFAULT_SCANS_SORT.sort) p.set('sort', s.sort);
  if (s.dir !== DEFAULT_SCANS_SORT.dir) p.set('dir', s.dir);
  return p;
}

export function scansFiltered(f: ScansFilter): boolean {
  return Object.values(f).some((v) => v !== '');
}

/** The filters that are asked of the server: the address's, without a library
 *  it doesn't have. null: not read yet, so the value is kept. */
export function effectiveScansFilter(f: ScansFilter, libraries: readonly { id: string }[] | null): ScansFilter {
  return libraries && !libraries.some((l) => l.id === f.library) ? { ...f, library: '' } : { ...f };
}

/** The filters and the sort as scans takes them: null for a filter that keeps
 *  every scan. */
export function scansVariables(f: ScansFilter, s: ScansSort) {
  return {
    library: f.library || null,
    by: BY[f.by] ?? null,
    state: STATE[f.state] ?? null,
    changes: f.changes ? true : null,
    sort: SORT[s.sort],
    descending: s.dir === 'desc',
  };
}

// ---- what is asked

/** A page of scans and how many the filters match; while anything is filtered
 *  ($filtered) also how many there are in all. */
export const SCANS_Q = `query Scans($library: ID, $by: ScanStarter, $state: ScanState, $changes: Boolean, $sort: ScanSort, $descending: Boolean, $first: Int, $after: String, $filtered: Boolean!) {
  scans(library: $library, by: $by, state: $state, changes: $changes, sort: $sort, descending: $descending, first: $first, after: $after) {
    total nextCursor
    rows { id status startedAt errorMessage library { id name } scope startedBy added changed gone passedOver took }
  }
  all: scans(first: 1) @include(if: $filtered) { total }
}`;

/** The list an older katalog-manager has: the newest, 200 at most. */
export const SCAN_JOBS_Q = `query ScanJobs {
  scanJobs(limit: 200) { id status startedAt errorMessage filesSeen itemsInserted itemsUpdated }
}`;

/** True when the scans can't be listed as the view lists them: a
 *  katalog-manager without scans (graph-gophers' validation errors), or a
 *  catalog whose database is older than the list of scans (UNAVAILABLE). */
export function noScans(e: unknown): boolean {
  const message = e instanceof Error ? e.message : String(e);
  return /Cannot query field "scans" on type "Query"|Unknown type "Scan(Starter|State|Sort)"/.test(message) || codeOf(e) === 'UNAVAILABLE';
}

// ---- what a library's scans do by themselves

/** When a library is scanned by itself, and next; and whether its folders are
 *  watched. Two questions of their own, as a katalog-manager without these
 *  fields refuses them: the view then says nothing of it. */
export const LIBRARY_SCANS_Q = `query LibraryScans { libraries { id scanMode scanInterval nextScan } }`;
export const LIBRARY_WATCH_Q = `query LibraryWatching { libraries { id watching watchingNote } }`;

export interface LibraryScans {
  id: string;
  scanMode: string;
  scanInterval: number;
  nextScan: string | null;
}
export interface LibraryWatch {
  id: string;
  watching: string | null;
  watchingNote: string | null;
}

/** When a library is scanned, as its settings say it; null for a mode the
 *  console doesn't know. minutes: the interval of a schedule, in the largest
 *  unit that divides it. */
export function scanModeText(mode: string, minutes: number): string | null {
  if (mode === 'WATCH') return W.whenFilesChange;
  if (mode === 'MANUAL') return W.onlyByHand;
  if (mode !== 'SCHEDULE' || !(minutes > 0)) return null;
  if (minutes % 1440 === 0) return W.everyDays(minutes / 1440);
  if (minutes % 60 === 0) return W.everyHours(minutes / 60);
  return W.everyMinutes(minutes);
}

// ---- what starts a scan

export const SCAN_LIBRARY = `mutation ScanLibrary($id: ID!) { scanLibrary(id: $id) { id } }`;
export const SCAN_LIBRARIES = `mutation ScanLibraries { scanLibraries { id } }`;
/** Every library, or an install without one, on any katalog-manager. */
export const TRIGGER_SCAN = `mutation TriggerScan { triggerScan(source: "nfs") { id status } }`;

/** The toast's words for the scans a request was answered with. */
export function scansStarted(n: number): string {
  return n === 1 ? TOASTS.scanStarted : W.scansStarted(fmtCount(n));
}

// ---- what a row says

/** A scan's state as a status shows it: running, information; done, neutral;
 *  failed, error. */
export function scanState(status: string): 'information' | 'neutral' | 'error' {
  return status === 'running' ? 'information' : status === 'failed' ? 'error' : 'neutral';
}
