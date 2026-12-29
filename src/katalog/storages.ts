// The storages titles are kept on (section Storages): what katalog-manager
// answers of them, whether the console has a page for them, and what the page
// says and offers. No React, so `npm test` runs it under node as it is.
import { fmtBytes } from './compliance.ts';
import { fmtCount } from './numbers.ts';
import { MOVE_WORDS, STORAGE_WORDS as W } from './words.ts';

const W_STAY = MOVE_WORDS.stay;

export interface Storage {
  name: string;
  // the fields from here to since are null while the catalog has one storage
  newTitles: boolean | null;
  leaveFree: number | null;
  /** wait, or the name of another storage */
  whenFull: string | null;
  state: 'CONNECTED' | 'NEARLY_FULL' | 'FULL' | 'AWAY' | null;
  since: string | null;
  // null where the storage never said its size
  sizeBytes: number | null;
  freeBytes: number | null;
  promisedBytes: number | null;
  movies: number;
  episodes: number;
  /** movies, series and episodes together */
  titles: number;
  // asked apart (PASSING_Q), and missing where katalog-manager knows no moves
  /** stay, or the name of the storage its finished titles go to */
  finishedTo?: string | null;
  toGo?: number | null;
  notMoved?: number | null;
}

/** Where a storage's finished titles go, and how many are not there yet. */
export interface Passing {
  name: string;
  finishedTo: string | null;
  toGo: number | null;
  notMoved: number | null;
}

export interface PassingData {
  storages: Passing[];
}

/** What a storage's finished titles going to another would come to. */
export interface PassPlan {
  titles: number;
  sizeBytes: number;
  freeBytes: number;
  fits: boolean;
}

export interface Volumes {
  folders: { volume: string }[];
}

export interface StoragesData {
  storages: Storage[];
}

export interface VolumesData {
  folderChoices: Volumes;
}

interface Setting {
  id: string;
  key: string;
  valueText: string | null;
}

export interface Probe {
  storages: { name: string }[];
  settings: Setting[];
}

/** The first storage's volume: it is always there. */
export const FIRST_STORAGE = 'media';

export const STORAGES_Q = `query Storages {
  storages { name newTitles leaveFree whenFull state since sizeBytes freeBytes promisedBytes movies episodes titles }
}`;

// the volumes are asked by themselves: listing them can hang while a storage
// is away, and nothing else waits for it
export const VOLUMES_Q = `query StorageVolumes {
  folderChoices { folders { volume } }
}`;

// what the page is decided from: the storages the catalog knows and the
// library's layout; the volumes only where these do not say it
export const PROBE_Q = `query StoragesPage {
  storages { name }
  settings { id key valueText }
}`;

export const ITEM_STORAGE_Q = `query ItemStorage($id: ID!) { item(id: $id) { storage } }`;

// asked apart from the table: a katalog-manager that knows storages and no
// moves refuses these, and the table stays
export const PASSING_Q = `query StoragesPassing {
  storages { name finishedTo toGo notMoved }
}`;

export const PASS_PLAN_Q = `query StoragePassPlan($name: String!, $to: String!) {
  storage(name: $name) { passPlan(to: $to) { titles sizeBytes freeBytes fits } }
}`;

/** The finished titles of a storage stay where they are. */
export const STAY = 'stay';

export const ADD_STORAGE =`mutation AddStorage($volume: String!) { addStorage(volume: $volume) { name } }`;
export const UPDATE_STORAGE = `mutation UpdateStorage($name: String!, $newTitles: Boolean, $leaveFree: Int, $whenFull: String) {
  updateStorage(name: $name, newTitles: $newTitles, leaveFree: $leaveFree, whenFull: $whenFull) { name }
}`;
// sent only where finished titles changed: a katalog-manager without moves
// doesn't take the argument
export const UPDATE_STORAGE_PASSING = `mutation UpdateStorage($name: String!, $newTitles: Boolean, $leaveFree: Int, $whenFull: String, $finishedTo: String) {
  updateStorage(name: $name, newTitles: $newTitles, leaveFree: $leaveFree, whenFull: $whenFull, finishedTo: $finishedTo) { name }
}`;
export const REMOVE_STORAGE =`mutation RemoveStorage($name: String!) { removeStorage(name: $name) }`;

/** True for the refusal of a katalog-manager that knows no storages. */
export function noStorages(error: string | null | undefined): boolean {
  return !!error && /Cannot query field "storages" on type "Query"/.test(error);
}

/** The library's layout as the catalog reads it: of a key held twice the row
 *  of the lowest id, without the spaces around it; legacy where none is set. */
export function layoutOf(settings: readonly Setting[]): 'v2' | 'legacy' {
  const row = settings.filter((s) => s.key.trim() === 'library.layout').sort((a, b) => (a.id < b.id ? -1 : 1))[0];
  return (row?.valueText ?? '').trim().toLowerCase() === 'v2' ? 'v2' : 'legacy';
}

/** Whether the console has the page: the layout is v2, and the catalog knows
 *  more than one storage or the platform mounts a volume beside the first one.
 *  null where only the volumes, not given, can tell. */
export function hasStoragesPage(p: Probe, volumes: Volumes | null): boolean | null {
  if (layoutOf(p.settings) !== 'v2') return false;
  if (p.storages.length > 1) return true;
  return volumes ? volumes.folders.some((f) => f.volume !== FIRST_STORAGE) : null;
}

/** The mounted volumes that are no storage: what add storage offers. */
export function freeVolumes(volumes: Volumes, storages: readonly { name: string }[]): string[] {
  const taken = new Set([FIRST_STORAGE, ...storages.map((s) => s.name)]);
  return volumes.folders.map((f) => f.volume).filter((v) => !taken.has(v));
}

// ---- what a row says

export function stateOf(s: Pick<Storage, 'state'>): { state: 'success' | 'warning' | 'error'; text: string } | null {
  switch (s.state) {
    case 'CONNECTED':
      return { state: 'success', text: W.connected };
    case 'NEARLY_FULL':
      return { state: 'warning', text: W.nearlyFull };
    case 'FULL':
      return { state: 'warning', text: W.full };
    case 'AWAY':
      return { state: 'error', text: W.away };
    default:
      return null;
  }
}

const NONE = '—';

export const newTitlesText = (s: Pick<Storage, 'newTitles'>) => (s.newTitles === null ? NONE : s.newTitles ? W.yes : W.no);
export const bytesText = (n: number | null) => (n === null ? NONE : fmtBytes(n));
export const leaveFreeText = (s: Pick<Storage, 'leaveFree'>) => (s.leaveFree === null ? NONE : `${s.leaveFree}\u00a0%`);

/** What new titles do while it is full; a storage that takes none has no say. */
export function whenFullText(s: Pick<Storage, 'newTitles' | 'whenFull'>): string {
  if (!s.newTitles || !s.whenFull) return NONE;
  return s.whenFull === 'wait' ? W.wait : s.whenFull;
}

/** How many movies and episodes lie on it. */
export const heldText = (s: Pick<Storage, 'movies' | 'episodes'>) => fmtCount(s.movies + s.episodes);

// ---- finished titles

export const finishedText = (s: Pick<Storage, 'finishedTo'>) => (!s.finishedTo ? NONE : s.finishedTo === STAY ? W_STAY : s.finishedTo);

/** to go and not moved: a number while the titles go somewhere, "—" where
 *  they stay. */
export const passingText = (finishedTo: string | null | undefined, n: number | null | undefined) =>
  !finishedTo || finishedTo === STAY || n === null || n === undefined ? NONE : fmtCount(n);

/** The storages the finished titles of name can go to: those whose own stay.
 *  None while another storage passes its titles on to this one. */
export function targetsOf(name: string, passing: readonly Passing[]): string[] {
  if (passing.some((p) => p.name !== name && p.finishedTo === name)) return [];
  return passing.filter((p) => p.name !== name && p.finishedTo === STAY).map((p) => p.name);
}

// ---- what a row offers

/** With one storage there is nothing to set, and the server knows none to. */
export const editable = (s: Pick<Storage, 'newTitles'>) => s.newTitles !== null;

/** A storage without a title, a series counted: never the first. */
export const removable = (s: Pick<Storage, 'newTitles' | 'titles' | 'name'>) => editable(s) && s.titles === 0 && s.name !== FIRST_STORAGE;

// ---- the edit dialog

export interface StorageForm {
  newTitles: boolean;
  leaveFree: string;
  whenFull: string;
  /** missing where the storage says nothing of its finished titles */
  finishedTo?: string;
}

export const formOf = (s: Storage): StorageForm => ({
  newTitles: !!s.newTitles,
  leaveFree: s.leaveFree === null ? '' : String(s.leaveFree),
  whenFull: s.whenFull ?? 'wait',
  ...(s.finishedTo ? { finishedTo: s.finishedTo } : {}),
});

/** The per cent typed; null where it is no whole number from 1 to 50. */
export function leaveFreeOf(text: string): number | null {
  if (!/^\s*\d{1,9}\s*$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= 50 ? n : null;
}

export interface StorageChange {
  name: string;
  newTitles?: true;
  leaveFree?: number;
  whenFull?: string;
  finishedTo?: string;
}

/** What differs from the storage the dialog opened with; null for nothing. */
export function changesOf(was: Storage, form: StorageForm): StorageChange | null {
  const before = formOf(was);
  const out: StorageChange = { name: was.name };
  if (form.newTitles && !before.newTitles) out.newTitles = true;
  const free = leaveFreeOf(form.leaveFree);
  if (free !== null && free !== was.leaveFree) out.leaveFree = free;
  if (form.whenFull !== before.whenFull) out.whenFull = form.whenFull;
  if (form.finishedTo !== before.finishedTo) out.finishedTo = form.finishedTo;
  return Object.keys(out).length > 1 ? out : null;
}

/** Whether a refusal is katalog-manager's own answer to what was asked: its
 *  sentence stands under the banner's details. A busy or failed catalog is
 *  said as everywhere. */
export function saidByServer(code: string | null): boolean {
  return !!code && code !== 'CATALOG_BUSY' && code !== 'CATALOG_FAILED';
}
