// The view missing (section Missing episodes): every missing episode of the
// library, its address, and what it asks katalog-manager. No React, no DOM,
// so `npm test` runs it under node as it is.
import type { SortDir } from '../lib/apps.ts';

export type GapSortKey = 'aired' | 'series';
export const GAP_SORTS: readonly GapSortKey[] = ['aired', 'series'];

/** The search, the filter library and the sort, as the address holds them. */
export interface MissingQuery {
  search: string;
  library: string;
  sort: GapSortKey;
  dir: SortDir;
}

export interface MissingRow {
  series: { id: string; title: string };
  seasonNumber: number;
  episodeNumber: number;
  title: string | null;
  airDate: string;
}

/** The direction a column sorts in first: the newest day, A first by series. */
export function firstGapDir(sort: GapSortKey): SortDir {
  return sort === 'series' ? 'asc' : 'desc';
}

export function missingOf(params: URLSearchParams): MissingQuery {
  const sort = GAP_SORTS.find((s) => s === params.get('sort')) ?? 'aired';
  const dir = params.get('dir');
  return {
    // no title holds this character, and katalog-manager refuses a search with it
    search: (params.get('q') ?? '').replaceAll('\u0000', ''),
    library: params.get('library') ?? '',
    sort,
    dir: dir === 'asc' || dir === 'desc' ? dir : firstGapDir(sort),
  };
}

/** The address's query: each value that is not the default. */
export function missingParamsOf(q: MissingQuery): URLSearchParams {
  const p = new URLSearchParams();
  if (q.search) p.set('q', q.search);
  if (q.library) p.set('library', q.library);
  if (q.sort !== 'aired') p.set('sort', q.sort);
  if (q.dir !== firstGapDir(q.sort)) p.set('dir', q.dir);
  return p;
}

export function missingVariables(q: MissingQuery) {
  return {
    search: q.search.trim() || null,
    library: q.library || null,
    sort: q.sort === 'series' ? 'SERIES' : 'AIRED',
    descending: q.dir === 'desc',
  };
}

/** gaps.csv with exactly these, one left out where the variable is null. */
export function missingCsvUrl(base: string, vars: ReturnType<typeof missingVariables>): string {
  const q = new URLSearchParams();
  for (const [name, value] of Object.entries(vars)) if (value !== null) q.set(name, String(value));
  return `${base.replace(/\/+$/, '')}/gaps.csv?${q}`;
}

/** A page of the missing episodes and how many the search and the filter
 *  match, with how many series of the library have no number; while anything
 *  is filtered ($filtered) also how many there are in all. */
export const MISSING_Q = `query Missing($search: String, $library: ID, $sort: EpisodeGapSort, $descending: Boolean, $first: Int, $after: String, $filtered: Boolean!) {
  episodeGaps(search: $search, library: $library, sort: $sort, descending: $descending, first: $first, after: $after) {
    total unknownSeries nextCursor
    rows { series { id title } seasonNumber episodeNumber title airDate }
  }
  all: episodeGaps(first: 1) @include(if: $filtered) { total }
}`;

export const missingRowId = (r: MissingRow) => `${r.series.id}:${r.seasonNumber}:${r.episodeNumber}`;

/** The series' page with the row's season open. */
export const missingHref = (r: MissingRow) => `/item/${r.series.id}?season=${r.seasonNumber}`;

/** Where "series unknown" leads: the view series with its filter missing on
 *  unknown, of the library chosen. */
export function unknownHref(library: string): string {
  const p = new URLSearchParams();
  if (library) p.set('library', library);
  p.set('gaps', 'unknown');
  return `/series?${p}`;
}
