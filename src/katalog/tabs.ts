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
  steps: 'steps',
  assets: 'assets',
  media: 'segments',
  chapters: 'chapters',
  trailers: 'trailers',
  cast: 'cast',
  credits: 'credits',
} as const;

export type CountedTab = keyof typeof COUNTED_TABS;

/** A counted tab's two parts, the name and the count through fmtCount (a zero
 *  as "0"); null where the rows are not known yet, so no count is shown. */
export function tabParts(tab: CountedTab, n: number | null | undefined, lang?: string): { name: string; count: string | null } {
  return { name: COUNTED_TABS[tab], count: n == null ? null : fmtCount(n, lang) };
}

/** The tab's accessible name: its name, then its count, one comma between. */
export function tabName(tab: CountedTab, n: number | null | undefined, lang?: string): string {
  const p = tabParts(tab, n, lang);
  return p.count == null ? p.name : `${p.name}, ${p.count}`;
}
