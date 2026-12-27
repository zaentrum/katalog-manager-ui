// The views movies, series and other (section Movies, series and other): what
// they ask katalog-manager, and what their address's filters and sort come to.
// No React, no DOM, so `npm test` runs it under node as it is.
import type { ListView, TitleSortKey, TitlesFilter, TitlesSort } from '../lib/apps.ts';
import { hasOriginalVar } from './catalog.ts';
import type { CatalogStatus } from './catalogStatus.ts';
import { TITLES_WORDS as W, UNKNOWN_STATUS } from './words.ts';

/** A row of a list, or a poster. The numbers of a series are null on anything
 *  else. */
export interface TitleRow {
  id: string;
  type: string;
  title: string;
  year: number | null;
  posterUrl: string | null;
  isPackaged: boolean;
  catalogStatus: CatalogStatus | null;
  hasOriginal: boolean | null;
  originalBytes: number | null;
  packageBytes: number | null;
  inLibrary: { id: string; name: string } | null;
  match: string | null;
  createdAt: string | null;
  seasonCount: number | null;
  episodeCount: number | null;
  readyEpisodeCount: number | null;
  goneEpisodeCount: number | null;
  episodeBytes: number | null;
}

/** A page of a view's titles and how many the filters match; while anything is
 *  filtered ($filtered) also how many the view holds in all. */
export const TITLES_Q = `query Titles($view: TitleView, $search: String, $type: String, $genre: String, $year: Int, $hasOriginal: Boolean, $missing: Boolean, $library: ID, $match: TitleMatch, $sort: TitleSort, $descending: Boolean, $first: Int, $after: String, $filtered: Boolean!) {
  titles(view: $view, search: $search, type: $type, genre: $genre, year: $year, hasOriginal: $hasOriginal, missing: $missing, library: $library, match: $match, sort: $sort, descending: $descending, first: $first, after: $after) {
    total nextCursor
    rows { id type title year posterUrl isPackaged catalogStatus hasOriginal originalBytes packageBytes inLibrary { id name } match createdAt seasonCount episodeCount readyEpisodeCount goneEpisodeCount episodeBytes }
  }
  all: titles(view: $view, first: 1) @include(if: $filtered) { total }
}`;

/** How many titles the view other holds: it is in the navigation only while
 *  it holds something. */
export const OTHER_COUNT_Q = `{ titles(view: OTHER, first: 1) { total } }`;

export const LIBRARIES_Q = `{ libraries { id name } }`;

/** True when katalog-manager has no libraries (an older one). */
export function noLibraries(error: string | null | undefined): boolean {
  return !!error && /Cannot query field "libraries" on type "Query"/.test(error);
}

const VIEW: Record<ListView, 'MOVIES' | 'SERIES' | 'OTHER'> = { movies: 'MOVIES', series: 'SERIES', other: 'OTHER' };

const SORT: Record<TitleSortKey, string> = {
  added: 'ADDED',
  title: 'TITLE',
  year: 'YEAR',
  original: 'ORIGINAL_SIZE',
  package: 'PACKAGE_SIZE',
  seasons: 'SEASONS',
  episodes: 'EPISODES',
  ready: 'READY_EPISODES',
  gone: 'GONE_EPISODES',
  size: 'EPISODES_SIZE',
};

const MATCH: Record<string, string> = { matched: 'MATCHED', 'not-matched': 'NOT_MATCHED', 'by-hand': 'BY_HAND' };

/** A view's filters and sort as titles and titles.csv take them: null for a
 *  filter that keeps every title. */
export function titlesVariables(view: ListView, f: TitlesFilter, s: TitlesSort) {
  return {
    view: VIEW[view],
    search: f.search.trim() || null,
    type: f.type || null,
    genre: f.genre || null,
    year: f.year ? parseInt(f.year, 10) : null,
    hasOriginal: hasOriginalVar(f.hasOriginal),
    missing: f.file === 'gone' ? true : null,
    library: f.library || null,
    match: MATCH[f.match] ?? null,
    sort: SORT[s.sort],
    descending: s.dir === 'desc',
  };
}

/** titles.csv with exactly these: the same names, one left out where the
 *  variable is null (katalog-manager refuses a name it doesn't know). */
export function titlesCsvUrl(base: string, vars: ReturnType<typeof titlesVariables>): string {
  const q = new URLSearchParams();
  for (const [name, value] of Object.entries(vars)) if (value !== null) q.set(name, String(value));
  return `${base.replace(/\/+$/, '')}/titles.csv?${q}`;
}

/** The filters that are asked of the server: the address's, without a genre
 *  or a library it doesn't have, and without the filter file while the catalog
 *  has no libraries. null: not read yet, so the value is kept. */
export function effectiveFilter(
  f: TitlesFilter,
  known: { genres: readonly string[] | null; libraries: readonly { id: string }[] | null },
): TitlesFilter {
  const { genres, libraries } = known;
  const out = { ...f };
  if (genres && !genres.includes(out.genre)) out.genre = '';
  if (libraries && !libraries.some((l) => l.id === out.library)) out.library = '';
  if (libraries && !libraries.length) out.file = '';
  return out;
}

/** A title's match in the column: "—" for what has none. */
export function matchText(match: string | null | undefined): string {
  if (!match) return '—';
  if (match === 'MATCHED') return W.matched;
  if (match === 'NOT_MATCHED') return W.notMatched;
  return match === 'BY_HAND' ? W.byHand : UNKNOWN_STATUS;
}
