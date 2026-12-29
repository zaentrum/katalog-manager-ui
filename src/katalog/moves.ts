// Moves between storages (section Moves between storages): what katalog-manager
// is asked about the titles that move, the table moves' filters in the address,
// and what a row and a title's head say. No React, so `npm test` runs it under
// node as it is.
import { MOVE_WORDS as W } from './words.ts';

export type MoveState = 'WAITING' | 'COPYING' | 'CHECKING' | 'MOVED' | 'STAYS' | 'TO_GO';

export interface MoveRow {
  id: string;
  itemId: string;
  /** null for a title that was removed since */
  title: string | null;
  /** the storages' names; null for one that is none any more */
  from: string | null;
  to: string | null;
  state: MoveState;
  reason: string | null;
  /** the reason in words */
  waitsFor: string | null;
  /** which file a title stays for, by its path in the title's folder */
  file: string | null;
  sizeBytes: number;
  /** "40 %" */
  done: string | null;
}

export interface MovesData {
  storageMoves: { total: number; nextCursor: string | null; rows: MoveRow[] };
  all?: { total: number };
}

export const MOVES_Q = `query StorageMoves($storage: String, $state: StorageMoveState, $first: Int, $after: String, $filtered: Boolean!) {
  storageMoves(storage: $storage, state: $state, first: $first, after: $after) {
    total nextCursor
    rows { id itemId title from to state reason waitsFor file sizeBytes done }
  }
  all: storageMoves(first: 1) @include(if: $filtered) { total }
}`;

export const END_MOVE = `mutation EndMove($itemId: ID!) { endMove(itemId: $itemId) }`;

/** The storages a title can be moved to, asked as the dialog opens. */
export const MOVE_STORAGES_Q = `query MoveStorages { storages { name } }`;

export const MOVE_PLAN_Q = `query MovePlan($itemId: ID!, $storage: String!) { movePlan(itemId: $itemId, storage: $storage) { sizeBytes episodes } }`;

export const MOVE_TITLE = `mutation MoveTitle($itemId: ID!, $storage: String!) { moveTitle(itemId: $itemId, storage: $storage) { id } }`;

/** Whether a title moves, and where to: three questions in one, a row each, so
 *  that a series is not asked for its whole list. */
export const MOVING_Q = `query ItemMoving($id: ID!) {
  copying: storageMoves(itemId: $id, state: COPYING, first: 1) { rows { to } }
  checking: storageMoves(itemId: $id, state: CHECKING, first: 1) { rows { to } }
  waiting: storageMoves(itemId: $id, state: WAITING, first: 1) { rows { to } }
}`;

export type MovingData = Record<'copying' | 'checking' | 'waiting', { rows: { to: string | null }[] }>;

/** Where the title is on its way to, what is copied or checked before what
 *  waits; null where nothing of it waits, copies or checks. */
export function movingOf(d: MovingData | null | undefined): { to: string | null } | null {
  return d?.copying.rows[0] ?? d?.checking.rows[0] ?? d?.waiting.rows[0] ?? null;
}

/** True for the refusal of a katalog-manager that knows storages and not their
 *  moves. */
export function noMoves(error: string | null | undefined): boolean {
  return (
    !!error &&
    /Cannot query field "(finishedTo|toGo|notMoved)" on type "Storage"|Cannot query field "storageMoves" on type "Query"|Unknown type "StorageMoveState"/.test(error)
  );
}

/** The titles that have a storage: a movie, an episode and a series. */
export const movable = (type: string | null | undefined) => type === 'movie' || type === 'episode' || type === 'series';

// ---- the address of the table's filters

/** The states by their names in the address, in the filter's order. */
export const STATE_FILTERS = ['copying', 'checking', 'waiting', 'moved', 'stays', 'to-go'] as const;
export type StateFilter = (typeof STATE_FILTERS)[number] | '';

export interface MovesFilter {
  storage: string;
  state: StateFilter;
}

export const NO_MOVES_FILTER: Readonly<MovesFilter> = { storage: '', state: '' };

const ENUMS: Record<(typeof STATE_FILTERS)[number], MoveState> = {
  copying: 'COPYING',
  checking: 'CHECKING',
  waiting: 'WAITING',
  moved: 'MOVED',
  stays: 'STAYS',
  'to-go': 'TO_GO',
};

/** The filters of the address. A storage there is none of, or a state the
 *  filter doesn't have, is all. */
export function movesFilterOf(params: URLSearchParams, storages: readonly string[]): MovesFilter {
  const storage = params.get('storage') ?? '';
  const state = params.get('state') ?? '';
  return {
    storage: storages.includes(storage) ? storage : '',
    state: STATE_FILTERS.find((s) => s === state) ?? '',
  };
}

export function movesParamsOf(f: MovesFilter): URLSearchParams {
  const p = new URLSearchParams();
  if (f.storage) p.set('storage', f.storage);
  if (f.state) p.set('state', f.state);
  return p;
}

export const movesFiltered = (f: MovesFilter) => !!(f.storage || f.state);

export function movesVariables(f: MovesFilter) {
  return { storage: f.storage || null, state: f.state ? ENUMS[f.state] : null };
}

/** The word of each state, as the filter and a row say it. */
export const STATE_WORDS: Record<MoveState, string> = {
  COPYING: W.copying,
  CHECKING: W.checking,
  WAITING: W.waiting,
  MOVED: W.moved,
  STAYS: W.stays,
  TO_GO: W.toGo,
};

export const stateWordOf = (s: (typeof STATE_FILTERS)[number]) => STATE_WORDS[ENUMS[s]];

export function moveStateOf(state: MoveState): { state: 'success' | 'warning' | 'information' | 'neutral'; text: string } {
  const tone = state === 'STAYS' ? 'warning' : state === 'MOVED' ? 'success' : state === 'COPYING' || state === 'CHECKING' ? 'information' : 'neutral';
  return { state: tone, text: STATE_WORDS[state] };
}

/** Whether a row offers end move: until the switch. A title that stays as its
 *  move was ended has none to end, and one still to go has no move. */
export function canEnd(row: Pick<MoveRow, 'state' | 'reason'>): boolean {
  if (row.state === 'STAYS') return row.reason !== 'ENDED';
  return row.state === 'WAITING' || row.state === 'COPYING' || row.state === 'CHECKING';
}
