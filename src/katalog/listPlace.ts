// What the browser keeps of a list: whether its view shows the table or the
// posters, and, while the console is open, where the admin was in it, so that
// the back button from a title returns to the same place. No React, so npm
// test runs it under node.
import type { ListView } from '../lib/apps.ts';

export type Layout = 'table' | 'posters';

const KEY = (view: ListView) => `katalog.layout.${view}`;
// what was chosen since the console opened: it holds where the browser's
// storage is not available, or refuses
const chosen = new Map<ListView, Layout>();

/** The layout a view shows: the one chosen for it, else the table. */
export function layoutOf(view: ListView): Layout {
  const now = chosen.get(view);
  if (now) return now;
  try {
    return globalThis.localStorage?.getItem(KEY(view)) === 'posters' ? 'posters' : 'table';
  } catch {
    return 'table';
  }
}

export function keepLayout(view: ListView, layout: Layout): void {
  chosen.set(view, layout);
  try {
    globalThis.localStorage?.setItem(KEY(view), layout);
  } catch {
    // a browser without storage, or with a full one: kept while the console is open
  }
}

/** Where the admin was in a view's list: its question, the rows shown of it,
 *  how far it was scrolled and the title that was opened. */
export interface Place<R> {
  key: string;
  rows: readonly R[];
  total: number | null;
  all: number | null;
  next: string | null;
  scroll: number;
  opened: string | null;
}

/** The lists that keep their place: the three of titles and the view
 *  missing. */
export type PlaceKey = ListView | 'missing';

const places = new Map<PlaceKey, Place<unknown>>();

export function keepPlace<R>(view: PlaceKey, place: Place<R>): void {
  places.set(view, place);
}

export function placeOf<R>(view: PlaceKey): Place<R> | null {
  return (places.get(view) as Place<R> | undefined) ?? null;
}

/** Where the admin was on a series' page: the seasons open, how far it was
 *  scrolled and the episode that was opened. */
export interface SeriesPlace {
  open: readonly string[];
  scroll: number;
  opened: string | null;
}

const seriesPlaces = new Map<string, SeriesPlace>();

export function keepSeriesPlace(id: string, place: SeriesPlace): void {
  seriesPlaces.set(id, place);
}

export function seriesPlaceOf(id: string): SeriesPlace | null {
  return seriesPlaces.get(id) ?? null;
}

/** Whether a list or a series' page is come back to, rather than opened: by the browser's back,
 *  by a page's button that leads back to it, or after a delete on such a
 *  page. */
export function comesBack(navigation: string, state: unknown): boolean {
  const s = state as { restore?: unknown; deleted?: unknown } | null;
  return navigation === 'POP' || !!s?.restore || !!s?.deleted;
}
