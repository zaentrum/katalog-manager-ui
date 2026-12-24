// The console's two apps and their views (K.C2): which views each app has, in
// which order and group, at which address, under which name and icon, and the
// window's title each gives. The design system's app layout and side
// navigation draw them; this file decides what they are given. Pure, so npm
// test runs it under node.
import { fmtCount } from '../katalog/numbers.ts';

export type AppKey = 'catalog' | 'admin';

export interface App {
  key: AppKey;
  // name: the app's heading, the word of its tile on the home page and of the
  // top bar (no line under it: the heading says it)
  name: string;
}

export const APPS: Record<AppKey, App> = {
  catalog: { key: 'catalog', name: 'catalog' },
  admin: { key: 'admin', name: 'catalog admin' },
};

// The product's name, as the window's title and the top bar end with it.
export const PRODUCT = 'zaentrum';

// appKeyOf is the app the console runs as, by the address it is mounted at:
// catalog admin where the mount names manage, the catalog elsewhere.
export function appKeyOf(base: string): AppKey {
  return base.toLowerCase().includes('manage') ? 'admin' : 'catalog';
}

export type ViewKey = 'titles' | 'collections' | 'attention' | 'scans' | 'activity' | 'processing' | 'rules' | 'leftovers' | 'libraries' | 'settings';

export interface View {
  key: ViewKey;
  app: AppKey;
  // name: the view's name in the side navigation, its heading and the
  // window's title
  name: string;
  // icon: the name of its line icon in the design system's set
  icon: 'film' | 'layers' | 'triangle-alert' | 'folder-search' | 'activity' | 'workflow' | 'list-checks' | 'folder-x' | 'folders' | 'settings';
  // path: its address under the app's, '' for the app's own
  path: string;
  group: 'work' | 'setup';
}

// Every view, in the order of the section The two apps and their views.
export const VIEWS: readonly View[] = [
  { key: 'titles', app: 'catalog', name: 'titles', icon: 'film', path: '', group: 'work' },
  { key: 'collections', app: 'catalog', name: 'collections', icon: 'layers', path: 'collections', group: 'work' },
  { key: 'attention', app: 'admin', name: 'needs attention', icon: 'triangle-alert', path: 'attention', group: 'work' },
  { key: 'scans', app: 'admin', name: 'scans', icon: 'folder-search', path: 'scans', group: 'work' },
  { key: 'activity', app: 'admin', name: 'activity', icon: 'activity', path: 'activity', group: 'work' },
  { key: 'processing', app: 'admin', name: 'processing', icon: 'workflow', path: 'processing', group: 'work' },
  { key: 'rules', app: 'admin', name: 'rules', icon: 'list-checks', path: 'rules', group: 'work' },
  { key: 'leftovers', app: 'admin', name: 'leftovers', icon: 'folder-x', path: 'leftovers', group: 'work' },
  { key: 'libraries', app: 'admin', name: 'libraries', icon: 'folders', path: 'libraries', group: 'setup' },
  { key: 'settings', app: 'admin', name: 'settings', icon: 'settings', path: 'settings', group: 'setup' },
];

// The addresses that lead to another: today's scan is scans.
export const REDIRECTS: Readonly<Record<string, string>> = { scan: 'scans' };

// viewsOf is an app's views in their groups, work then setup, each in the
// table's order.
export function viewsOf(app: AppKey): { name: 'work' | 'setup'; views: View[] }[] {
  const of = VIEWS.filter((v) => v.app === app);
  return (['work', 'setup'] as const).map((name) => ({ name, views: of.filter((v) => v.group === name) })).filter((g) => g.views.length > 0);
}

// hrefOf is a view's address as a route of the app: '/' for the app's own.
export function hrefOf(view: Pick<View, 'path'>): string {
  return `/${view.path}`;
}

// The pages about one thing, under their view's address: a title and a person
// under titles.
const INSIDE: Readonly<Record<string, ViewKey>> = { item: 'titles', person: 'titles' };

// viewAt is the view an address of the app belongs to (pathname: the route,
// without the app's mount), and whether it is a page inside that view; none
// for the app's own address of catalog admin, which opens on a view of its
// choosing (openingView), nor for one that is no view's.
export function viewAt(app: AppKey, pathname: string): { view: View; inside: boolean } | undefined {
  const first = pathname.split('/').filter(Boolean)[0] ?? '';
  const inside = INSIDE[first];
  if (inside) {
    const view = VIEWS.find((v) => v.app === app && v.key === inside);
    return view && { view, inside: true };
  }
  const view = VIEWS.find((v) => v.app === app && v.path === first);
  if (!view) return undefined;
  return { view, inside: pathname.split('/').filter(Boolean).length > 1 };
}

// windowTitle is the window's title: the view, or the thing a page is about,
// then the app and the product, “titles · catalog · zaentrum”. Without
// either, the app and the product.
export function windowTitle(app: AppKey, what?: string | null): string {
  return [what?.trim(), APPS[app].name, PRODUCT].filter(Boolean).join(' · ');
}

// openingView is where catalog admin opens from its own address: on needs
// attention where a processing step has failed or a title breaks a rule, or
// where either count couldn't be read (null), the view saying why; on scans
// where nothing does. undefined while a count is still on its way.
export function openingView(failed: number | null | undefined, breaking: number | null | undefined): 'attention' | 'scans' | undefined {
  if (failed === undefined || breaking === undefined) return undefined;
  if (failed === null || breaking === null) return 'attention';
  return failed > 0 || breaking > 0 ? 'attention' : 'scans';
}

// attentionCount is the number needs attention carries in the side
// navigation: the failed steps and the titles that break a rule together;
// none where there are none or a count isn't known.
export function attentionCount(failed: number | null | undefined, breaking: number | null | undefined): number | undefined {
  const n = (failed ?? 0) + (breaking ?? 0);
  return n > 0 ? n : undefined;
}

// attentionNav is what the side navigation shows beside the view needs
// attention: its number in the warning colour, and what a screen reader hears
// in place of the bare number, "needs attention, 12"; nothing where the count
// is none.
export function attentionNav(n: number | undefined): { count?: number; attention?: true; label?: string } {
  return n ? { count: n, attention: true, label: `needs attention, ${fmtCount(n)}` } : {};
}

// ---- the address kept through signing in

// returnTo is what the sign-in carries as its state: the address open when
// it began, under the app's mount (base, "/katalog/"), with its query and
// hash; none for the sign-in's own callback.
export function returnTo(base: string, location: { pathname: string; search: string; hash: string }): string | undefined {
  const mount = base.replace(/\/+$/, '');
  if (!location.pathname.startsWith(`${mount}/`) && location.pathname !== mount) return undefined;
  if (location.pathname.startsWith(`${mount}/auth/callback`)) return undefined;
  return `${location.pathname}${location.search}${location.hash}`;
}

// afterSignIn is the address to show once the sign-in has come back: the one
// its state carried, where it is an address of this app; else the app's own.
// Anything else, another app's or another site's, is not followed.
export function afterSignIn(base: string, state: unknown): string {
  const mount = base.replace(/\/+$/, '');
  const home = `${mount}/`;
  if (typeof state !== 'string' || !state.startsWith('/') || state.startsWith('//')) return home;
  if (state !== mount && !state.startsWith(`${mount}/`)) return home;
  if (state.startsWith(`${mount}/auth/callback`)) return home;
  return state;
}

// ---- a view's filters, and a title's tab, in the address

// The filters of titles, by their names in the address (section Titles).
export interface TitlesFilter {
  search: string;
  type: string;
  genre: string;
  year: string;
  library: string;
  match: string;
  hasOriginal: string;
  file: string;
}

export const NO_TITLES_FILTER: Readonly<TitlesFilter> = { search: '', type: '', genre: '', year: '', library: '', match: '', hasOriginal: '', file: '' };

const TITLES_PARAMS: readonly [keyof TitlesFilter, string][] = [
  ['search', 'q'],
  ['type', 'type'],
  ['genre', 'genre'],
  ['year', 'year'],
  ['library', 'library'],
  ['match', 'match'],
  ['hasOriginal', 'original'],
  ['file', 'file'],
];

// The values of the filters that have a fixed list; '' is all of them.
export const TITLE_TYPES = ['movie', 'series', 'episode', 'album'] as const;
export const TITLE_MATCHES = ['matched', 'not-matched', 'by-hand'] as const;
const FIXED: Partial<Record<keyof TitlesFilter, readonly string[]>> = {
  type: TITLE_TYPES,
  match: TITLE_MATCHES,
  hasOriginal: ['yes', 'no'],
  file: ['gone'],
};

// titlesFilterOf reads the filters from the address's query; a filter it
// doesn't name, or names with a value the filter doesn't have, is all. The
// genres and the libraries there are, the server says (effectiveFilter).
export function titlesFilterOf(params: URLSearchParams): TitlesFilter {
  const f: TitlesFilter = { ...NO_TITLES_FILTER };
  for (const [key, name] of TITLES_PARAMS) {
    const v = params.get(name) ?? '';
    const values = FIXED[key];
    f[key] = values && !values.includes(v) ? '' : v;
  }
  // no title holds this character, and katalog-manager refuses a search with it
  f.search = f.search.replaceAll('\u0000', '');
  if (f.year && !/^\d{1,4}$/.test(f.year)) f.year = '';
  return f;
}

// filtered says whether any filter of titles is set: an empty list is then
// no match, not a catalog without titles. A search of spaces alone is none.
export function filtered(f: TitlesFilter): boolean {
  return Object.values({ ...f, search: f.search.trim() }).some((v) => v !== '');
}

// The sort of titles: the five columns that sort, and the direction.
export const TITLE_SORTS = ['added', 'title', 'year', 'original', 'package'] as const;
export type TitleSortKey = (typeof TITLE_SORTS)[number];
export type SortDir = 'asc' | 'desc';
export interface TitlesSort {
  sort: TitleSortKey;
  dir: SortDir;
}

// firstDir is the direction a column sorts in first: A first by title, else
// the newest and the largest.
export function firstDir(sort: TitleSortKey): SortDir {
  return sort === 'title' ? 'asc' : 'desc';
}

// The view opens on the newest added.
export const DEFAULT_SORT: Readonly<TitlesSort> = { sort: 'added', dir: 'desc' };

// titlesSortOf reads the sort from the address's query: added where it names
// none that sorts, the column's first direction where it names none.
export function titlesSortOf(params: URLSearchParams): TitlesSort {
  const sort = TITLE_SORTS.find((s) => s === params.get('sort')) ?? DEFAULT_SORT.sort;
  const dir = params.get('dir');
  return { sort, dir: dir === 'asc' || dir === 'desc' ? dir : firstDir(sort) };
}

// titlesParamsOf is the address's query for the filters and the sort: each
// one set, none for a default, in the section's order.
export function titlesParamsOf(f: TitlesFilter, s: TitlesSort = DEFAULT_SORT): URLSearchParams {
  const p = new URLSearchParams();
  for (const [key, name] of TITLES_PARAMS) if (f[key]) p.set(name, f[key]);
  if (s.sort !== DEFAULT_SORT.sort) p.set('sort', s.sort);
  if (s.dir !== firstDir(s.sort)) p.set('dir', s.dir);
  return p;
}

// The tabs of a title's page by their names in the address, the section's
// (details, files, segments), and by the tab of today's page each opens.
const TAB_NAMES: Readonly<Record<string, string>> = {
  overview: 'details',
  episodes: 'episodes',
  steps: 'steps',
  assets: 'files',
  tracks: 'tracks',
  media: 'segments',
  chapters: 'chapters',
  trailers: 'trailers',
  cast: 'cast',
  diagnostics: 'diagnostics',
};

// The tab the page opens on, which the address leaves out.
export const FIRST_TAB = 'overview';

// tabOf is the tab the address names (`tab`), of those the page has (tabs),
// else the first.
export function tabOf(params: URLSearchParams, tabs: readonly string[]): string {
  const named = params.get('tab');
  const tab = Object.keys(TAB_NAMES).find((t) => TAB_NAMES[t] === named);
  return tab && tabs.includes(tab) ? tab : FIRST_TAB;
}

// tabParamsOf is the address's query for a tab: none for the first.
export function tabParamsOf(tab: string): URLSearchParams {
  const p = new URLSearchParams();
  if (tab !== FIRST_TAB && TAB_NAMES[tab]) p.set('tab', TAB_NAMES[tab]);
  return p;
}

// The titles list hands its query to the page of a title opened from it, so
// that page's back button returns to the list as it was filtered.
export interface ListHandOver {
  list: string;
}

// backToList is the address of the titles list a page was opened from, with
// its filters; the list's own address where none was handed.
export function backToList(state: unknown): string {
  const list = (state as Partial<ListHandOver> | null)?.list;
  return typeof list === 'string' && /^\?[^#]*$/.test(list) && list.length > 1 ? `/${list}` : '/';
}
