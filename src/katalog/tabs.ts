// The tabs of a title's page and a person's: a tab is its name alone, and what
// it holds is counted as a fact inside it. Pure, so npm test runs it under
// node.

import { fmtCount } from './numbers.ts';

/** A tab's one fact: the name of what the tab lists, and how many. A count of
 *  zero is "0". */
export function tabCount(name: string, n: number, lang?: string): { name: string; value: string }[] {
  return [{ name, value: fmtCount(n, lang) }];
}

/** The tabs of a title's page that list rows, with the value of each tab and
 *  the name of what it lists. */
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

/** The fact a counted tab shows: its list's name and the rows it holds. */
export function countedTabFact(tab: CountedTab, n: number, lang?: string): { name: string; value: string }[] {
  return tabCount(COUNTED_TABS[tab], n, lang);
}
