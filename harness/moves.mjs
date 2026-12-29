// The moves of the stand-in (section Moves between storages): storageMoves,
// movePlan, moveTitle and endMove on the storages of storages.mjs, kept in
// memory, with made-up titles.
//
// The page's ?mock= picks the state (storages.mjs seeds the storages):
//   moves       media, fast (nearly full, its finished titles going to media)
//               and large; moves in every state
//   movesmany   the same with 1,200 moves that wait
//   movesdown   the same, the moves can't be read
//   storages…   no move; one can be ordered
//   oldmoves    a katalog-manager that knows storages and no moves
//   old         a katalog-manager that knows no storages
// Cookie mock-fail: moveTitle or endMove =<the code of a refusal>.
const GB = 1e9;

export const MOVE_REFUSALS = {
  STORAGE_PASSES_ON: 'The finished titles of “fast” go to “media”: the title would go back. Nothing was changed.',
  STORAGE_FULL: 'The title can’t lie on “fast”: it is larger than the storage takes.',
  STORAGE_AWAY: 'The storage “fast” is away. Nothing was changed.',
  NOT_FOUND: 'No move of this title waits or runs.',
  CATALOG_BUSY: 'The catalog is busy. Nothing was changed. Try again.',
  UNAVAILABLE: 'The catalog’s titles can’t be moved until its database is updated.',
};

const FILE = 'versions/91ab44d2-7c0e-4f5a-9b1d-6e2a8c3f0d17/original.mkv';

const move = (n, title, from, to, state, more = {}) => ({
  id: `mv${n}`, itemId: `m${String(n).padStart(3, '0')}`, title, from, to, state, reason: null, waitsFor: null, file: null,
  sizeBytes: 2.6 * GB, done: null, auto: true, ...more,
});
const waits = (reason, waitsFor) => ({ state: 'WAITING', reason, waitsFor });
const stays = (reason, waitsFor, file = null) => ({ state: 'STAYS', reason, waitsFor, file });

function seededMoves(scenario) {
  if (scenario === 'movesmany') {
    return Array.from({ length: 1200 }, (_, i) => move(i + 2, `Reel ${String(i + 1).padStart(4, '0')}`, 'fast', 'media', 'WAITING', waits('TURN', 'turn')));
  }
  if (scenario !== 'moves' && scenario !== 'movesdown') return [];
  return [
    move(2, 'Vellmar Station', 'fast', 'media', 'COPYING', { done: '40 %' }),
    move(3, 'The Glass Orchard', 'fast', 'media', 'CHECKING', { done: '96 %', sizeBytes: 7.4 * GB }),
    move(4, 'North of the Weir', 'fast', 'media', 'WAITING', waits('TURN', 'turn')),
    move(5, 'Salt and Cinder', 'fast', 'media', 'WAITING', waits('WORK', 'work')),
    move(6, 'The Quiet Ferry', 'media', 'large', 'WAITING', { ...waits('NO_ROOM', 'room'), auto: false, sizeBytes: 41 * GB }),
    move(7, 'Lantern Court', 'media', 'large', 'WAITING', { ...waits('NOT_MOUNTED', 'large: not mounted'), auto: false }),
    move(8, 'Harrow Fen', 'fast', 'media', 'STAYS', stays('DAMAGED', 'damaged', FILE)),
    move(9, 'Chapter 2', 'fast', 'media', 'STAYS', stays('ENDED', 'ended')),
    move(10, 'Low Tide at Orrin', 'fast', 'media', 'MOVED', { done: '100 %' }),
    move(11, null, 'fast', 'media', 'MOVED', { done: '100 %' }),
  ];
}

// the titles still to go of a storage that passes them on; they have no move
function toGoRows(all) {
  const names = ['Ashgrove', 'The Tin Harbour', 'Winter at Sele', 'Cormorant', 'The Long Meadow', 'Ninefold', 'Bellwether', 'Saltmarsh Road', 'Quill', 'The Hollow Year', 'Marram', 'Tollhouse', 'Fennick', 'Driftwood Lane'];
  return all.filter((s) => s.finishedTo && s.finishedTo !== 'stay').flatMap((s) =>
    Array.from({ length: s.toGo ?? 0 }, (_, i) => ({
      ...move(500 + i, names[i % names.length], s.name, s.finishedTo, 'TO_GO'),
      id: `m${500 + i}`,
    })));
}

const held = new Map();
const movesOf = (scenario) => {
  if (!held.has(scenario)) held.set(scenario, seededMoves(scenario));
  return held.get(scenario);
};

const refusal = (op, code, message = MOVE_REFUSALS[code]) => ({ errors: [{ message, path: [op], extensions: { code } }] });
const row = ({ auto: _, ...r }) => r;

// a page of the moves of vars, as the server cuts it
function page(vars, scenario, storages) {
  const to = vars.state === 'TO_GO' ? toGoRows(storages) : movesOf(scenario);
  const all = to.filter((m) =>
    (!vars.storage || m.from === vars.storage || m.to === vars.storage) && (vars.state === 'TO_GO' || !vars.state || m.state === vars.state));
  const after = vars.after ? Number(/^c(\d+)$/.exec(vars.after)?.[1] ?? NaN) : 0;
  if (Number.isNaN(after)) return null;
  const first = Math.min(200, vars.first ?? 50);
  const rows = all.slice(after, after + first);
  return { total: all.length, nextCursor: after + first < all.length ? `c${after + first}` : null, rows: rows.map(row) };
}

/** The answer to a query or mutation about moves; null for any other.
 *  storages: the scenario's storages, several or one. */
export function movesAnswer(query, vars, scenario, mode, storages) {
  // the three questions of a title's head, in one
  if (/query ItemMoving\b/.test(query)) {
    const of = (state) => ({ rows: movesOf(scenario).filter((m) => m.itemId === vars.id && m.state === state).slice(0, 1).map((m) => ({ to: m.to })) });
    return { data: { copying: of('COPYING'), checking: of('CHECKING'), waiting: of('WAITING') } };
  }
  if (/\bstorageMoves\s*\(/.test(query)) {
    if (scenario === 'movesdown') return { errors: [{ message: 'the moves could not be read: connection refused', path: ['storageMoves'] }] };
    const of = storages.length > 1 ? page(vars, scenario, storages) : { total: 0, nextCursor: null, rows: [] };
    if (!of) return refusal('storageMoves', 'BAD_CURSOR', 'after is no cursor of this list');
    return { data: { storageMoves: of, ...(vars.filtered ? { all: { total: movesOf(scenario).length } } : {}) } };
  }
  const op = /\b(movePlan|moveTitle|endMove)\s*\(/.exec(query)?.[1];
  if (!op) return null;
  if (mode && MOVE_REFUSALS[mode]) return refusal(op, mode);
  if (op === 'endMove') return endMove(vars, scenario, storages);
  const target = storages.find((s) => s.name === vars.storage);
  if (!target) return refusal(op, 'NOT_FOUND', `unknown storage: ${vars.storage}`);
  if (target.finishedTo && target.finishedTo !== 'stay') {
    return refusal(op, 'STORAGE_PASSES_ON', `The finished titles of “${target.name}” go to “${target.finishedTo}”: the title would go back. Nothing was changed.`);
  }
  if (target.state === 'AWAY') return refusal(op, 'STORAGE_AWAY', `The storage “${target.name}” is away. Nothing was changed.`);
  const series = /^s\d$/.test(vars.itemId);
  if (op === 'movePlan') return { data: { movePlan: { sizeBytes: series ? 31 * GB : 2.6 * GB, episodes: series ? 8 : 0 } } };
  const all = movesOf(scenario);
  const next = move(900 + all.length, 'Dunmarch', 'fast', vars.storage, 'WAITING', { ...waits('TURN', 'turn'), itemId: vars.itemId, auto: false });
  all.push(next);
  return { data: { moveTitle: [{ id: next.id }] } };
}

function endMove({ itemId }, scenario, storages) {
  const all = movesOf(scenario);
  const ended = all.filter((m) => m.itemId === itemId && m.state !== 'MOVED' && !(m.state === 'STAYS' && m.reason === 'ENDED'));
  if (ended.length === 0) return refusal('endMove', 'NOT_FOUND');
  for (const m of ended) {
    // one its storage's finishedTo had ordered stays from then on
    if (m.auto) {
      const from = storages.find((s) => s.name === m.from);
      if (from && m.state !== 'STAYS') from.notMoved = (from.notMoved ?? 0) + 1;
      Object.assign(m, stays('ENDED', 'ended'), { done: null });
    } else {
      all.splice(all.indexOf(m), 1);
    }
  }
  return { data: { endMove: true } };
}
