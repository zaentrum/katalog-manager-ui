// The view titles (section Titles): what it asks katalog-manager, and what
// its address's filters and sort come to. No React, no DOM, so `npm test`
// runs it under node as it is.
import type { TitleSortKey, TitlesFilter, TitlesSort } from '../lib/apps.ts';
import { hasOriginalVar } from './catalog.ts';
import { fmtCount } from './numbers.ts';
import { TITLES_WORDS as W, UNKNOWN_STATUS } from './words.ts';

/** A row of the list. An older katalog-manager says no library, match or
 *  time added, and an older one still nothing of what is on disk. */
export interface TitleRow {
  id: string;
  type: string;
  title: string;
  year: number | null;
  posterUrl: string | null;
  isPackaged: boolean;
  overallStatus: { overallStatus: string | null } | null;
  hasOriginal?: boolean | null;
  originalBytes?: number | null;
  packageBytes?: number | null;
  inLibrary?: { id: string; name: string } | null;
  match?: string | null;
  createdAt?: string | null;
}

/** A page of titles and how many the filters match; while anything is
 *  filtered ($filtered) also how many there are in all. */
export const TITLES_Q = `query Titles($search: String, $type: String, $genre: String, $year: Int, $hasOriginal: Boolean, $missing: Boolean, $library: ID, $match: TitleMatch, $sort: TitleSort, $descending: Boolean, $first: Int, $after: String, $filtered: Boolean!) {
  titles(search: $search, type: $type, genre: $genre, year: $year, hasOriginal: $hasOriginal, missing: $missing, library: $library, match: $match, sort: $sort, descending: $descending, first: $first, after: $after) {
    total nextCursor
    rows { id type title year posterUrl isPackaged overallStatus { overallStatus } hasOriginal originalBytes packageBytes inLibrary { id name } match createdAt }
  }
  all: titles(first: 1) @include(if: $filtered) { total }
}`;

export const LIBRARIES_Q = `{ libraries { id name } }`;

/** The most an older katalog-manager's items answers: with this many, there
 *  may be more, and how many is not known. */
export const ITEMS_MOST = 200;

/** True when katalog-manager has no titles (an older one): graph-gophers'
 *  validation errors, of which the console keeps the first few. */
export function noTitles(error: string | null | undefined): boolean {
  return !!error && /Cannot query field "titles" on type "Query"|Unknown type "Title(Match|Sort)"/.test(error);
}

/** True when katalog-manager has no libraries (an older one). */
export function noLibraries(error: string | null | undefined): boolean {
  return !!error && /Cannot query field "libraries" on type "Query"/.test(error);
}

const SORT: Record<TitleSortKey, string> = { added: 'ADDED', title: 'TITLE', year: 'YEAR', original: 'ORIGINAL_SIZE', package: 'PACKAGE_SIZE' };

const MATCH: Record<string, string> = { matched: 'MATCHED', 'not-matched': 'NOT_MATCHED', 'by-hand': 'BY_HAND' };

/** The filters and the sort as titles and titles.csv take them: null for a
 *  filter that keeps every title. */
export function titlesVariables(f: TitlesFilter, s: TitlesSort) {
  return {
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
 *  has no libraries. null: not read yet, so the value is kept. An older
 *  katalog-manager (older) takes no library, match or file. */
export function effectiveFilter(
  f: TitlesFilter,
  known: { genres: readonly string[] | null; libraries: readonly { id: string }[] | null; older: boolean },
): TitlesFilter {
  const { genres, libraries, older } = known;
  const out = { ...f };
  if (genres && !genres.includes(out.genre)) out.genre = '';
  if (libraries && !libraries.some((l) => l.id === out.library)) out.library = '';
  if (libraries && !libraries.length) out.file = '';
  if (older) Object.assign(out, { library: '', match: '', file: '' });
  return out;
}

/** A title's match in the column: "—" for what has none. */
export function matchText(match: string | null | undefined): string {
  if (!match) return '—';
  if (match === 'MATCHED') return W.matched;
  if (match === 'NOT_MATCHED') return W.notMatched;
  return match === 'BY_HAND' ? W.byHand : UNKNOWN_STATUS;
}

/** The filter bar's count, of everything that matches: "2,644" while nothing
 *  filters, "312 of 2,644" while something does; none where it isn't known. */
export function titlesCount(total: number | null, all: number | null, filtering: boolean): string | undefined {
  if (total === null) return undefined;
  return filtering && all !== null ? `${fmtCount(total)} of ${fmtCount(all)}` : fmtCount(total);
}

/** What stands under the table: the rows shown of all that match, and how
 *  many the next page adds (none: every row is shown). */
export function shownOf(shown: number, total: number, hasNext: boolean, page: number): { shown: string; more: string | null } {
  const of = Math.max(total, shown);
  const left = of - shown;
  return {
    shown: `${fmtCount(shown)} of ${fmtCount(of)}`,
    more: hasNext ? W.showMore(fmtCount(left > 0 ? Math.min(page, left) : page)) : null,
  };
}
