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
  /** a series' missing episodes; null or absent where unknown */
  gapCount?: number | null;
}

/** A page of a view's titles and how many the filters match; while anything is
 *  filtered ($filtered) also how many the view holds in all. gaps: with a
 *  series' missing episodes and their filter. */
const titlesQuery = (gaps: boolean) => `query Titles($view: TitleView, $search: String, $type: String, $genre: String, $year: Int, $hasOriginal: Boolean, $missing: Boolean, $library: ID, $match: TitleMatch, ${gaps ? '$gaps: GapsFilter, ' : ''}$sort: TitleSort, $descending: Boolean, $first: Int, $after: String, $filtered: Boolean!) {
  titles(view: $view, search: $search, type: $type, genre: $genre, year: $year, hasOriginal: $hasOriginal, missing: $missing, library: $library, match: $match, ${gaps ? 'gaps: $gaps, ' : ''}sort: $sort, descending: $descending, first: $first, after: $after) {
    total nextCursor
    rows { id type title year posterUrl isPackaged catalogStatus hasOriginal originalBytes packageBytes inLibrary { id name } match createdAt seasonCount episodeCount readyEpisodeCount goneEpisodeCount episodeBytes${gaps ? ' gapCount' : ''} }
  }
  all: titles(view: $view, first: 1) @include(if: $filtered) { total }
}`;
export const TITLES_Q = titlesQuery(false);
/** The view series, of a katalog-manager that keeps the episode lists. */
export const SERIES_TITLES_Q = titlesQuery(true);

/** True when katalog-manager keeps no episode lists (an older one). */
export function noGaps(error: string | null | undefined): boolean {
  return (
    !!error &&
    /Cannot query field "(gapCount|episodeList)" on type "Item"|Cannot query field "episodeGaps" on type "Query"|Unknown argument "gaps" on field "(Query\.)?titles"|Unknown type "(GapsFilter|EpisodeGapSort)"/.test(error)
  );
}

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
  gaps: 'GAPS',
};

const MATCH: Record<string, string> = { matched: 'MATCHED', 'not-matched': 'NOT_MATCHED', 'by-hand': 'BY_HAND' };
const GAPS: Record<string, string> = { some: 'SOME', none: 'NONE', unknown: 'UNKNOWN' };

/** A view's filters and sort as titles and titles.csv take them: null for a
 *  filter that keeps every title. gaps stands only where it is set, so that
 *  the other views and an older katalog-manager are asked as before. */
export function titlesVariables(view: ListView, f: TitlesFilter, s: TitlesSort): TitlesVariables {
  return {
    ...(GAPS[f.gaps] ? { gaps: GAPS[f.gaps] } : {}),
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

export interface TitlesVariables {
  view: 'MOVIES' | 'SERIES' | 'OTHER';
  search: string | null;
  type: string | null;
  genre: string | null;
  year: number | null;
  hasOriginal: boolean | null;
  missing: boolean | null;
  library: string | null;
  match: string | null;
  gaps?: string;
  sort: string;
  descending: boolean;
}

/** The same question of a katalog-manager that keeps no episode lists:
 *  without the filter missing, and a sort by it as the view opens. */
export function withoutGaps(vars: TitlesVariables): TitlesVariables {
  const { gaps: _, ...rest } = vars;
  return rest.sort === 'GAPS' ? { ...rest, sort: 'ADDED', descending: true } : rest;
}

/** titles.csv with exactly these: the same names, one left out where the
 *  variable is null (katalog-manager refuses a name it doesn't know). */
export function titlesCsvUrl(base: string, vars: TitlesVariables): string {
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

/** A title breaks between its words; one with a word too long for any cell
 *  breaks inside it rather than widen the table. */
export const LONGEST_WHOLE_WORD = 20;
export function wordsClass(title: string): string {
  return title.split(/\s+/).some((w) => w.length > LONGEST_WHOLE_WORD) ? 'kat__break' : 'kat__words';
}

/** A title's match in the column: "—" for what has none. */
export function matchText(match: string | null | undefined): string {
  if (!match) return '—';
  if (match === 'MATCHED') return W.matched;
  if (match === 'NOT_MATCHED') return W.notMatched;
  return match === 'BY_HAND' ? W.byHand : UNKNOWN_STATUS;
}
