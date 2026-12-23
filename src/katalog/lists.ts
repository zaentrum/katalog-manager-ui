// What a list read a page at a time says of its numbers (section Lists): the
// count in the filter bar and the line under the table. No React, no DOM, so
// `npm test` runs it under node as it is.
import { fmtCount } from './numbers.ts';
import { PAGE_ROWS } from './paged.ts';
import { LIST_WORDS as W } from './words.ts';

/** The most an older katalog-manager's list answers in one go: with this
 *  many, there may be more, and how many is not known. */
export const ONE_ANSWER_MOST = 200;

/** The filter bar's count, of everything that matches: "2,644" while nothing
 *  filters, "312 of 2,644" while something does; none where it isn't known. */
export function listCount(total: number | null, all: number | null, filtering: boolean): string | undefined {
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

/** The numbers of a list on the screen. current: the rows are of the question
 *  asked now. older: a katalog-manager that answers one list without pages,
 *  and no count past what it answers. */
export function listNumbers(
  paged: { rows: readonly unknown[]; total: number | null; all: number | null; next: string | null; read: boolean },
  { current, older, filtering }: { current: boolean; older: boolean; filtering: boolean },
): { matching: number | null; count: string | undefined; footer: { shown: string; more: string | null } | null } {
  const shown = paged.rows.length;
  // how many match, the one number the filter bar and the footer give: no
  // fewer than the rows shown, where a row removed since is still among them
  const matching = paged.total === null ? null : Math.max(paged.total, shown);
  const all = paged.all === null ? null : Math.max(paged.all, matching ?? 0);
  const read = current && paged.read && shown > 0;
  const footer = !read
    ? null
    : matching !== null
      ? shownOf(shown, matching, !!paged.next, PAGE_ROWS)
      : older
        ? { shown: W.newest(fmtCount(shown)), more: null }
        : null;
  return { matching, count: current && paged.read ? listCount(matching, all, filtering) : undefined, footer };
}
