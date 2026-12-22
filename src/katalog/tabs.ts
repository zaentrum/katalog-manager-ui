// The tabs of a title's page and a person's: a tab is its name and, on the
// tabs that list rows, its count beside the name as one more element, so an
// admin sees which tabs are empty before opening one. Pure, so npm test runs
// it under node.

import { fmtCount } from './numbers.ts';

/** A tab's one fact: the name of what the tab lists, and how many. A count of
 *  zero is "0". */
export function tabCount(name: string, n: number, lang?: string): { name: string; value: string }[] {
  return [{ name, value: fmtCount(n, lang) }];
}

/** The tabs of a title's page that list rows, with the name of what each
 *  lists. */
export const COUNTED_TABS = {
  episodes: 'episodes',
  steps: 'steps',
  assets: 'assets',
  tracks: 'tracks',
  media: 'segments',
  chapters: 'chapters',
  trailers: 'trailers',
  cast: 'cast',
  credits: 'credits',
} as const;

export type CountedTab = keyof typeof COUNTED_TABS;

/** True when katalog-manager does not count an item's episodes and tracks
 *  (an older one refuses the fields, graph-gophers' validation errors): the
 *  title is read again without them. */
export function withoutCounts(error: string | null | undefined): boolean {
  return !!error && /Cannot query field "(episodeCount|trackCount)" on type "Item"/.test(error);
}

/** True for the error of one of the two counts that could not be read, by its
 *  path: katalog-manager answers that count null beside it, and the rest of
 *  the title stands. */
export function countUnread(e: { path?: readonly (string | number)[] }): boolean {
  const [of, field, ...below] = e.path ?? [];
  return of === 'item' && (field === 'episodeCount' || field === 'trackCount') && below.length === 0;
}

/** A counted tab's two parts, the name and the count through fmtCount (a zero
 *  as "0"); null where the rows are not known yet, so no count is shown. */
export function tabParts(tab: CountedTab, n: number | null | undefined, lang?: string): { name: string; count: string | null } {
  return { name: COUNTED_TABS[tab], count: n == null ? null : fmtCount(n, lang) };
}
