// What a removal left behind (katalog-manager's leftovers): the queries, and
// what the view and its dialog say of them. No React, so `npm test` runs it
// under node as it is.
import { fmtBytes } from './compliance.ts';
import { oneText, placeOf } from './files.ts';
import { fmtCount } from './numbers.ts';
import type { State } from './status.ts';
import { LEFTOVER_WORDS as W, UNKNOWN_STATUS } from './words.ts';

export interface Leftover {
  titleId: string;
  title: string | null;
  removedAt: string | null;
  kind: string;
  // what the folder is known by; what is shown is its storage and storagePath
  path: string;
  storage?: string | null;
  storagePath?: string;
  sizeBytes: number | null;
  state: string;
  detail: string | null;
}

export interface LeftoverPage {
  rows: Leftover[];
  total: number;
  unread: string[];
  unreadFolders?: string[];
}

export interface LeftoverRemoval {
  removed: number;
  bytes: number;
  kept: { path: string; storage?: string | null; storagePath?: string; state: string; detail: string | null }[];
  unread: string[];
  unreadFolders?: string[];
}

const ROW = 'titleId title removedAt kind path storage storagePath sizeBytes state detail';
export const LEFTOVERS_Q = `query Leftovers($first: Int, $offset: Int) {
  leftovers(first: $first, offset: $offset) { total unread unreadFolders rows { ${ROW} } }
}`;
// one title's, which a removal takes together
export const LEFTOVERS_OF_Q = `query LeftoversOf($id: ID!, $offset: Int) {
  leftovers(titleId: $id, first: 200, offset: $offset) { total unread unreadFolders rows { ${ROW} } }
}`;
export const REMOVE_LEFTOVERS = `mutation RemoveLeftovers($id: ID!) {
  removeLeftovers(titleId: $id) { removed bytes unread unreadFolders kept { path storage storagePath state detail } }
}`;

/** The folder of a leftover, or of one a removal kept, where one text has to do. */
export function folderText(r: { path: string; storage?: string | null; storagePath?: string }): string {
  return oneText(placeOf(r.path, r.storage, r.storagePath));
}

/** The folders that could not be read, as they are shown. */
export function unreadFolders(r: { unread: string[]; unreadFolders?: string[] }): string[] {
  return r.unreadFolders ?? r.unread.map((path) => oneText(placeOf(path)));
}

// Only a folder in this state is deleted.
export const REMOVABLE = 'REMOVABLE';

const STATES: Readonly<Record<string, { text: string; state: State }>> = {
  REMOVABLE: { text: W.removable, state: 'information' },
  LINK: { text: W.link, state: 'warning' },
  UNREADABLE: { text: W.unreadable, state: 'warning' },
  UNKNOWN: { text: W.unknown, state: 'neutral' },
  IN_USE: { text: W.inUse, state: 'neutral' },
  ORIGINAL: { text: W.original, state: 'warning' },
  RESTORABLE: { text: W.restorable, state: 'neutral' },
  KEPT: { text: W.kept, state: 'neutral' },
  WRITTEN: { text: W.written, state: 'information' },
};

/** A state as the screen says it; one the console does not know is
 *  "unknown", never its raw name. */
export function leftoverState(s: string): { text: string; state: State } {
  return Object.hasOwn(STATES, s) ? STATES[s] : { text: UNKNOWN_STATUS, state: 'neutral' };
}

export function leftoverKind(kind: string): string {
  return kind === 'HANDOFF' ? W.handoff : kind === 'PACKAGE' ? W.package : '—';
}

/** The removable folders, as the question before removing shows them. */
export function goingOf(rows: readonly Leftover[]): Leftover[] {
  return rows.filter((r) => r.state === REMOVABLE);
}

/** Whether what would go is no longer what was shown: other folders, or
 *  another size. */
export function goingChanged(shown: readonly Leftover[], now: readonly Leftover[]): boolean {
  const of = (rows: readonly Leftover[]) => JSON.stringify(goingOf(rows).map((r) => [r.path, r.sizeBytes]).sort());
  return of(shown) !== of(now);
}

/** What a removal did, where it did not do all that was shown; null where it
 *  did. shown: the title's folders as the question showed them. */
export function partlyRemoved(shown: readonly Leftover[], r: LeftoverRemoval): { text: string; facts: { name: string; value: string }[] } | null {
  const going = goingOf(shown);
  const staying = new Set(shown.filter((x) => x.state !== REMOVABLE).map((x) => x.path));
  // a folder shown as staying, and kept, is as told
  const kept = r.kept.filter((k) => !staying.has(k.path));
  if (r.removed === going.length && kept.length === 0 && r.unread.length === 0) return null;
  return {
    text: r.removed > 0 ? W.partly : W.notRemoved,
    facts: [
      { name: W.removedFolders, value: fmtCount(r.removed) },
      { name: W.size, value: fmtBytes(r.bytes) },
      ...kept.flatMap((k) => [
        { name: W.keptFolder, value: folderText(k) },
        { name: W.state, value: leftoverState(k.state).text },
        ...(k.detail ? [{ name: W.details, value: k.detail }] : []),
      ]),
      ...unreadFolders(r).map((folder) => ({ name: W.notRead, value: folder })),
    ],
  };
}
