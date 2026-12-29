// The storages of the stand-in (section Storages): katalog-manager's storages,
// the volumes folderChoices lists, the library's layout and a title's storage,
// with addStorage, updateStorage and removeStorage, kept in memory.
//
// The page's ?mock= picks the state:
//   (none)          one storage, no further volume, layout legacy: no page
//   storages        media nearly full and taking no new titles, fast taking
//                   them; the volume archive is mounted and no storage
//   storagesfull    fast full, new titles going to media meanwhile
//   storagesaway    fast away
//   storagesnosize  fast away and never said its size
//   storagesbare    fast holds no title, and can be removed
//   storagesone     one storage, the volume fast mounted, layout v2
//   storageslegacy  the volume fast mounted, layout legacy: no page
//   storagesnovolume  layout v2 and no further volume: no page
//   storagesunmounted  fast away, its volume no longer mounted: the page stays
//   storagesdown    the storages can't be read
//   moves…          finished titles that go and titles that move (moves.mjs)
//   oldmoves        a katalog-manager that knows storages and none of finished
//                   titles and moves
//   old             a katalog-manager that knows no storages
// Cookie mock-fail: addStorage, updateStorage and removeStorage =<the code of a
// refusal>.
import { movesAnswer } from './moves.mjs';

const TB = 1e12;
const GB = 1e9;

const hoursAgo = (h) => new Date(Date.now() - h * 3_600_000).toISOString();
const since = hoursAgo(5);

// what a refusal says, as katalog-manager's sentences
export const REFUSALS = {
  VOLUME_UNKNOWN: 'No volume with this name is mounted.',
  LAYOUT_LEGACY: 'Storages need the library layout v2.',
  STORAGE_IN_USE: 'The volume holds a library\'s folder or files of titles.',
  STORAGE_MARKED: 'The volume is a storage of another platform.',
  STORAGE_UNFIT: 'The volume can\'t be a storage: it can\'t be written to.',
  STORAGE_AWAY: 'The storage “fast” is away. Nothing was changed.',
  STORAGE_HOLDS_TITLES: '46 titles lie on this storage.',
  NOT_FOUND: 'unknown storage: fast',
  STORAGE_PASSES_ON: 'The finished titles of “fast” go on: a storage’s titles can’t go there. Nothing was changed.',
  CATALOG_BUSY: 'The catalog is busy. Nothing was changed. Try again.',
  UNAVAILABLE: 'The catalog\'s storages can\'t be changed until its database is updated.',
};

const storage = (name, more) => ({
  name, newTitles: false, leaveFree: 5, whenFull: 'wait', finishedTo: 'stay', toGo: null, notMoved: null, state: 'CONNECTED', since,
  sizeBytes: 2 * TB, freeBytes: 1.4 * TB, promisedBytes: 0, movies: 0, series: 0, episodes: 0, ...more,
});
// the one storage of an installation that has no other: it has no fields
const only = () => storage('media', {
  newTitles: null, leaveFree: null, whenFull: null, finishedTo: null, state: null, since: null, promisedBytes: null,
  sizeBytes: 8 * TB, freeBytes: 2.2 * TB, movies: 2410, series: 190, episodes: 8204,
});
const media = (more) => storage('media', {
  leaveFree: 1, state: 'NEARLY_FULL', sizeBytes: 8 * TB, freeBytes: 130 * GB, movies: 2410, series: 190, episodes: 8204, ...more,
});
const fast = (more) => storage('fast', { newTitles: true, promisedBytes: 42 * GB, movies: 12, series: 3, episodes: 34, ...more });

function seeded(scenario) {
  switch (scenario) {
    case 'storages':
    case 'storagesdown':
      return [media(), fast()];
    case 'storagesfull':
      return [media(), fast({ state: 'FULL', freeBytes: 60 * GB, whenFull: 'media' })];
    case 'storagesaway':
    case 'storagesunmounted':
      return [media(), fast({ state: 'AWAY' })];
    case 'storagesnosize':
      return [media(), fast({ state: 'AWAY', sizeBytes: null, freeBytes: null })];
    case 'storagesbare':
      return [media({ newTitles: true, state: 'CONNECTED', freeBytes: 2 * TB }), fast({ newTitles: false, promisedBytes: 0, movies: 0, series: 0, episodes: 0 })];
    case 'moves':
    case 'movesmany':
    case 'movesdown':
    case 'oldmoves':
      return [
        media({ state: 'CONNECTED', freeBytes: 2.1 * TB }),
        fast({ state: 'NEARLY_FULL', freeBytes: 90 * GB, finishedTo: 'media', toGo: 14, notMoved: 2 }),
        storage('large', { sizeBytes: 16 * TB, freeBytes: 9 * TB, movies: 640, series: 12, episodes: 310 }),
      ];
    default:
      return [only()];
  }
}

const VOLUMES = {
  storages: ['media', 'fast', 'archive'],
  storagesfull: ['media', 'fast'],
  storagesaway: ['media', 'fast'],
  storagesnosize: ['media', 'fast'],
  storagesbare: ['media', 'fast'],
  storagesdown: ['media', 'fast'],
  storagesone: ['media', 'fast'],
  storageslegacy: ['media', 'fast'],
  moves: ['media', 'fast', 'large'],
  movesmany: ['media', 'fast', 'large'],
  movesdown: ['media', 'fast', 'large'],
  oldmoves: ['media', 'fast', 'large'],
};
const volumesOf = (scenario) => ({ folders: (VOLUMES[scenario] ?? ['media']).map((volume) => ({ volume })) });
const V2 = ['storages', 'storagesfull', 'storagesaway', 'storagesnosize', 'storagesbare', 'storagesdown', 'storagesone', 'storagesnovolume', 'storagesunmounted', 'moves', 'movesmany', 'movesdown', 'oldmoves'];
const layoutRows = (scenario) => (V2.includes(scenario) ? [{ id: 'l1', key: 'library.layout', valueText: 'v2' }] : []);

const held = new Map();
const storagesOf = (scenario) => {
  if (!held.has(scenario)) held.set(scenario, seeded(scenario));
  return held.get(scenario);
};
const shown = (s) => ({ ...s, titles: s.movies + s.series + s.episodes });

const refusal = (op, code, message = REFUSALS[code]) => ({ errors: [{ message, path: [op], extensions: { code } }] });
const unknownField = (field, type) => ({ errors: [{ message: `Cannot query field "${field}" on type "${type}".`, locations: [{ line: 2, column: 3 }] }] });

// what a katalog-manager without moves says of a query that has them; null for
// a query it takes
const NEW = [['finishedTo', 'Storage'], ['toGo', 'Storage'], ['notMoved', 'Storage'], ['passPlan', 'Storage'], ['storageMoves', 'Query'], ['movePlan', 'Query'], ['moveTitle', 'Mutation'], ['endMove', 'Mutation']];
function unknownMoves(query) {
  const messages = [
    ...(/\$state: StorageMoveState\b/.test(query) ? ['Unknown type "StorageMoveState".'] : []),
    ...NEW.filter(([field]) => new RegExp(`\\b${field}\\b(?!\\s*:\\s*\\$)`).test(query)).map(([field, type]) => `Cannot query field "${field}" on type "${type}".`),
    ...(/\bfinishedTo: \$finishedTo\b/.test(query) ? ['Unknown argument "finishedTo" on field "Mutation.updateStorage".'] : []),
  ];
  return messages.length ? { errors: messages.map((message) => ({ message, locations: [{ line: 2, column: 3 }] })) } : null;
}

/** The answer to a query or mutation about storages; null for any other.
 *  settings: the stand-in's other settings. */
export function storagesAnswer(query, vars, scenario, mode, settings) {
  const old = scenario === 'old';
  if (old || scenario === 'oldmoves') {
    const refused = unknownMoves(query);
    // a catalog without storages refuses the storages themselves
    if (refused && !(old && /\bstorages?\s*[({]/.test(query))) return refused;
  }
  const moves = movesAnswer(query, vars, scenario, mode, storagesOf(scenario));
  if (moves) return moves;
  if (/\bpassPlan\s*\(/.test(query)) {
    if (old) return unknownField('storage', 'Query');
    return passPlan(vars, scenario);
  }
  if (/\bitem\s*\(id: \$id\)\s*\{\s*storage\s*\}/.test(query)) {
    if (old) return unknownField('storage', 'Item');
    return { data: { item: { storage: storagesOf(scenario).length > 1 ? 'fast' : null } } };
  }
  const mutation = /\b(addStorage|updateStorage|removeStorage)\s*\(/.exec(query)?.[1];
  if (mutation) {
    if (old) return unknownField(mutation, 'Mutation');
    if (mode && REFUSALS[mode]) return refusal(mutation, mode);
    if (mutation === 'addStorage') return addStorage(vars, scenario);
    if (mutation === 'updateStorage') return updateStorage(vars, scenario);
    return removeStorage(vars, scenario);
  }
  if (/query StorageVolumes\b/.test(query)) return { data: { folderChoices: volumesOf(scenario) } };
  if (!/\bstorages\s*\{/.test(query)) return null;
  if (old) return unknownField('storages', 'Query');
  const probe = /\bsettings\s*\{/.test(query);
  if (scenario === 'storagesdown' && !probe) return { errors: [{ message: 'the storages could not be read: connection refused', path: ['storages'] }] };
  // the finished titles only where they are asked for, as a server answers
  const passing = /\bfinishedTo\b/.test(query);
  return {
    data: {
      storages: storagesOf(scenario).map(shown).map(({ finishedTo, toGo, notMoved, ...s }) => (passing ? { ...s, finishedTo, toGo, notMoved } : s)),
      ...(probe ? { settings: [...settings, ...layoutRows(scenario)] } : {}),
    },
  };
}

function addStorage({ volume }, scenario) {
  const all = storagesOf(scenario);
  if (!volumesOf(scenario).folders.some((f) => f.volume === volume)) return refusal('addStorage', 'VOLUME_UNKNOWN');
  if (all.some((s) => s.name === volume)) return refusal('addStorage', 'STORAGE_IN_USE');
  // the first storage gets its fields with the second one
  if (all.length === 1) Object.assign(all[0], media({ newTitles: true, state: 'CONNECTED', freeBytes: all[0].freeBytes }));
  all.push(storage(volume, {}));
  return { data: { addStorage: { name: volume } } };
}

// what the storage's titles going to another would come to: they fit where
// what is used of it is free there
function passPlan({ name, to }, scenario) {
  const all = storagesOf(scenario);
  const s = all.find((x) => x.name === name);
  const t = all.find((x) => x.name === to);
  if (!s || !t) return refusal('storage', 'NOT_FOUND', `unknown storage: ${s ? to : name}`);
  if (t.finishedTo !== 'stay') return refusal('storage', 'STORAGE_PASSES_ON', `The finished titles of “${to}” go on: a storage’s titles can’t go there.`);
  const sizeBytes = (s.sizeBytes ?? 0) - (s.freeBytes ?? 0);
  return { data: { storage: { passPlan: { titles: s.movies + s.series + s.episodes, sizeBytes, freeBytes: t.freeBytes, fits: sizeBytes <= (t.freeBytes ?? 0) } } } };
}

function updateStorage({ name, newTitles, leaveFree, whenFull, finishedTo }, scenario) {
  const all = storagesOf(scenario);
  const s = all.find((x) => x.name === name);
  if (!s || s.newTitles === null) return refusal('updateStorage', 'NOT_FOUND', `unknown storage: ${name}`);
  if (leaveFree != null && (leaveFree < 1 || leaveFree > 50)) return refusal('updateStorage', 'BAD_INPUT', 'leaveFree is a number from 1 to 50, in per cent.');
  if (newTitles && s.state === 'AWAY') return refusal('updateStorage', 'STORAGE_AWAY');
  if (finishedTo != null && finishedTo !== 'stay') {
    const t = all.find((x) => x.name === finishedTo);
    if (!t || t.finishedTo !== 'stay' || all.some((x) => x.finishedTo === name)) return refusal('updateStorage', 'STORAGE_PASSES_ON');
  }
  if (newTitles) for (const x of all) x.newTitles = x === s;
  if (leaveFree != null) s.leaveFree = leaveFree;
  if (whenFull != null) s.whenFull = whenFull;
  if (finishedTo != null) {
    Object.assign(s, { finishedTo, toGo: finishedTo === 'stay' ? null : s.movies + s.episodes, notMoved: finishedTo === 'stay' ? null : 0 });
  }
  return { data: { updateStorage: { name } } };
}

function removeStorage({ name }, scenario) {
  const all = storagesOf(scenario);
  const at = all.findIndex((x) => x.name === name);
  if (at < 0) return refusal('removeStorage', 'NOT_FOUND', `unknown storage: ${name}`);
  if (at === 0) return refusal('removeStorage', 'STORAGE_IN_USE');
  const s = all[at];
  const titles = s.movies + s.series + s.episodes;
  if (titles > 0) return refusal('removeStorage', 'STORAGE_HOLDS_TITLES', titles === 1 ? '1 title lies on this storage.' : `${titles} titles lie on this storage.`);
  all.splice(at, 1);
  if (s.newTitles) all[0].newTitles = true;
  for (const x of all) if (x.finishedTo === name) Object.assign(x, { finishedTo: 'stay', toGo: null, notMoved: null });
  if (all.length === 1) Object.assign(all[0], { newTitles: null, leaveFree: null, whenFull: null, finishedTo: null, state: null, since: null, promisedBytes: null });
  return { data: { removeStorage: true } };
}
