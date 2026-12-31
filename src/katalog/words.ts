// The console's words for what an action did and what it couldn't do, in one
// place: a toast is one or two words from TOASTS, a banner says what could not
// be done in a few fixed words ("couldn’t retry Transcode"), and the
// technical part sits under its details. Pure, so npm test runs it under
// node.

// What an action did: the toast's whole text. The state of the thing
// (locked, packaged) is a status on its page, not a sentence here.
export const TOASTS = {
  scanStarted: 'scan started',
  enriched: 'enriched',
  matched: 'matched',
  saved: 'saved',
  unlocked: 'unlocked',
  packaging: 'packaging',
  alreadyPackaging: 'already packaging',
  noChanges: 'no changes',
  validated: 'validated',
  reencoding: 're-encoding',
  retried: 'retried',
  set: 'set',
  cleared: 'cleared',
  created: 'created',
  deleted: 'deleted',
  languageSet: 'language set',
} as const;

// The empty states, one short term each, the same wherever a view shows it.
export const EMPTY = {
  activity: 'no activity yet',
  steps: 'no steps',
  failed: 'no failed steps',
  episodes: 'no episodes',
  tracks: 'no tracks',
  rules: 'no rules',
  assets: 'no assets',
  segments: 'no segments',
  chapters: 'no chapters',
  trailers: 'no trailers',
  cast: 'no cast',
  diagnostics: 'no diagnostics',
  credits: 'no credits',
  settings: 'no settings',
} as const;

// The name of a row's action menu, for a screen reader: "actions for
// transcode".
export function actionsFor(name: string): string {
  return `actions for ${name}`;
}

// The rules table's words for a row a keyboard or screen-reader user meets:
// the status term a title that can't be processed again carries in its names
// (its checkbox is off), and the link past the filters to the table. The
// reason is the first line of the row's details, never in the name.
export const ROW_WORDS = {
  blocked: 'blocked',
  skipToTitles: 'skip to titles',
} as const;

// The words of the tracks dialog: the choices that are not a language, the
// code's label, and the one fact an admin acts on: a set language reaches the
// package only when the title is packaged again.
export const TRACK_WORDS = {
  asSource: 'as source',
  anotherCode: 'another code',
  codeLabel: 'ISO 639-2 code',
  appliedToPackage: 'applied to package',
  afterReencode: 'after re-encode',
} as const;

// Why a read or an action failed, one term of this list (the cause fact of a
// banner, the reason of an empty state); the server's own words are under
// details, never in the term.
export const REASONS = {
  unreachable: 'server not reachable',
  busy: 'server busy',
  problem: 'server problem',
  rejected: 'rejected',
  notAllowed: 'not allowed',
  notFound: 'not found',
  tooOld: 'server too old',
  changed: 'titles changed',
} as const;

export type Reason = (typeof REASONS)[keyof typeof REASONS];

// The names of what stands under a failure's details.
export const FAILURE_FACTS = { cause: 'cause', details: 'details', loaded: 'loaded' } as const;

// The banner where the service cannot retry; its reason is under details.
export const RETRIES_UNAVAILABLE = 'retries unavailable';

// The banner of an action done in part, its counts under details.
export const PARTLY_REENCODED = 're-encode partly started';
export const PARTLY_RETRIED = 'retry partly sent';

// The names of what a delete that ended away from the list says, as facts:
// the title is data, the counts are what the list's own outcome counts.
export const DELETED_FACTS = {
  title: 'title',
  items: 'items removed',
  files: 'media files removed',
  packages: 'packages removed',
  left: 'files',
  leftValue: 'left on disk',
  error: 'error',
  onlyCopies: 'only copies removed',
} as const;

// The delete dialog's words: what goes and what stays, each a name and its
// value, the two boxes, the statuses and the button.
export const REMOVAL_WORDS = {
  whatGoes: 'what goes',
  loading: 'loading',
  // where katalog-manager has no preview
  unknown: 'what goes: unknown',
  // a preview that says deleteItem would refuse
  refused: 'refused',
  seasons: 'seasons',
  episodes: 'episodes',
  episodesBefore: 'episodes before',
  files: 'media files',
  packages: 'packages',
  kept: 'kept',
  goneForGood: 'gone for good',
  withoutFile: 'left without a file',
  nextScan: 'next scan',
  reimports: 're-imports',
  undo: 'undo',
  none: 'none',
  deleteFiles: 'delete media files',
  deletePackages: 'delete packages',
  onlyCopy: 'only copy',
  title: 'title',
  titles: 'titles',
  regenerable: 'regenerable',
  keptOnDisk: 'kept on disk',
  delete: 'delete',
  series: 'series + episodes',
  season: 'season + episodes',
  plusFiles: '+ files',
  tryAgain: 'try again',
  close: 'close',
  // a removal done in part, one that stopped, and how much it had removed
  partly: 'partly deleted',
  removed: 'removed',
  unfinished: 'removal unfinished',
  // refusals said by themselves: nothing was changed
  catalogBusy: 'catalog busy',
  catalogFailed: 'catalog failed',
  episodesChanged: 'episodes changed',
  changedSince: 'what goes: changed',
} as const;

// The words every list of the console has: the choice that filters nothing,
// the line under the table, the sort of a narrow box and the list that the
// filters leave empty.
export const LIST_WORDS = {
  all: 'all',
  showMore: (n: string) => `show ${n} more`,
  newest: (n: string) => `newest ${n}`,
  sort: 'sort',
  noMatches: 'no matches',
  clearFilters: 'clear filters',
} as const;

// The views movies, series and other: their filters and choices, their
// columns and what stands in them, the toolbar, in the specification's words.
export const TITLES_WORDS = {
  ...LIST_WORDS,
  search: 'search',
  type: 'type',
  genre: 'genre',
  year: 'year',
  any: 'any',
  library: 'library',
  match: 'match',
  hasOriginal: 'has original',
  file: 'file',
  matched: 'matched',
  notMatched: 'not matched',
  byHand: 'by hand',
  gone: 'gone',
  title: 'title',
  original: 'original',
  package: 'package',
  packaged: 'packaged',
  ready: 'ready',
  status: 'status',
  added: 'added',
  seasons: 'seasons',
  episodes: 'episodes',
  filesGone: 'files gone',
  size: 'size',
  table: 'table',
  posters: 'posters',
  download: 'download',
  openScans: 'open scans',
  tryAgain: 'try again',
  back: 'back',
  noAccess: 'you don’t have access to this',
} as const;

// The missing episodes (section Missing episodes): the column and the filter
// of the view series, a poster's mark, a series' page and the view missing.
export const MISSING_WORDS = {
  ...LIST_WORDS,
  missing: 'missing',
  yes: 'yes',
  no: 'no',
  unknown: 'unknown',
  marked: (n: string) => `missing ${n}`,
  of: (there: string, all: string) => `${there} of ${all}`,
  notAired: 'not aired',
  notListed: 'not listed',
  episodeList: 'episode list',
  notMatched: 'not matched',
  matchedTwice: 'matched twice',
  notRead: 'not read',
  noList: 'no list',
  numbersDiffer: 'numbers differ',
  search: 'search missing episodes',
  searchName: 'search',
  library: 'library',
  seriesUnknown: 'series unknown',
  series: 'series',
  episode: 'episode',
  title: 'title',
  aired: 'aired',
  download: 'download',
  none: 'no missing episodes',
  what: 'the missing episodes',
  loading: 'Loading the missing episodes',
} as const;

// What each of the three views says of itself: its heading, the search's
// words, what it loads and what an empty one says.
export const VIEW_WORDS = {
  movies: { heading: 'movies', search: 'search movies', loading: 'Loading the movies', what: 'the movies', none: 'no movies yet' },
  series: { heading: 'series', search: 'search series', loading: 'Loading the series', what: 'the series', none: 'no series yet' },
  other: { heading: 'other', search: 'search titles', loading: 'Loading the titles', what: 'the titles', none: 'no other titles' },
} as const;

// The reason a view or a page couldn't load, by its cause, and what a list
// that couldn't be read again says of the rows it keeps.
export const REASON_SENTENCES = {
  unreachable: 'Can’t reach the server.',
  problem: 'The server ran into a problem.',
  busy: 'The server is busy.',
  rejected: 'The server didn’t accept the request. Check for an app update.',
} as const;

export function staleSince(minutes: number): string {
  const age = minutes < 1 ? 'just now' : minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
  return `Couldn’t refresh the list; it shows what was loaded ${age}.`;
}

// The empty state of a title's page whose title is gone.
export const TITLE_GONE = 'this title isn’t in the catalog anymore';

// The series' page and the episode's page.
export const SERIES_WORDS = {
  series: 'series',
  details: 'details',
  seasons: 'seasons',
  episodes: 'episodes',
  ready: 'ready',
  failed: 'failed',
  filesGone: 'files gone',
  size: 'size',
  genres: 'genres',
  age: 'age',
  expandAll: 'expand all',
  collapseAll: 'collapse all',
  season: (n: number) => `season ${n}`,
  noSeason: 'no season',
  specials: 'specials',
  minutes: (n: string) => `${n} min`,
  noEpisodes: 'no episodes',
  loading: 'loading episodes…',
  couldntLoad: 'couldn’t load the episodes',
  previous: 'previous',
  next: 'next',
  episode: 'episode',
} as const;

// The view scans: its heading, its filters and their choices, its columns and
// what stands in them, and what starts a scan, in the specification's words.
// files, inserted and updated are the columns of an older katalog-manager.
export const SCANS_WORDS = {
  ...LIST_WORDS,
  heading: 'scans',
  library: 'library',
  startedBy: 'started by',
  anAdmin: 'an admin',
  theSchedule: 'the schedule',
  aFileChange: 'a file change',
  state: 'state',
  running: 'running',
  done: 'done',
  failed: 'failed',
  changes: 'changes',
  withChanges: 'with changes',
  when: 'when',
  added: 'added',
  changed: 'changed',
  gone: 'gone',
  passedOver: 'passed over',
  took: 'took',
  files: 'files',
  inserted: 'inserted',
  updated: 'updated',
  scanNow: 'scan now',
  everyLibrary: 'every library',
  scansStarted: (n: string) => `${n} scans started`,
  noScans: 'no scans yet',
  // a scan that took in only what had changed
  theChangedFiles: 'the changed files',
  // what a library's scans do by themselves, and whether its folders are watched
  scans: 'scans',
  nextScan: 'next scan',
  watching: 'watching',
  on: 'on',
  unavailable: 'unavailable',
  whenFilesChange: 'when files change',
  onlyByHand: 'only by hand',
  everyMinutes: (n: number) => (n === 1 ? 'every minute' : `every ${n} minutes`),
  everyHours: (n: number) => (n === 1 ? 'every hour' : `every ${n} hours`),
  everyDays: (n: number) => (n === 1 ? 'every day' : `every ${n} days`),
} as const;

// The banner of a list that could not be read again, with what it shows.
export const STALE_LIST = 'couldn’t refresh the list';

// The empty state of a person or a title the catalog no longer holds.
export const NOT_IN_CATALOG = 'not in catalog';

// The retry-all dialog's fact of a step a worker is still running: its name
// and value.
export const RUNNING_STEPS = { name: 'running steps', value: 'left alone' } as const;

// The words of the re-encode dialog's facts: the names and the values, one
// fixed list.
export const REENCODE_WORDS = {
  encodes: 'encodes',
  theTitle: 'the title',
  eachEpisode: 'each episode with a file',
  settings: 'settings',
  current: 'current',
  meanwhile: 'plays meanwhile',
  currentPackage: 'current package',
  packagingStarts: 'when packaging starts',
  onDemand: 'on-demand transcoding',
  untilComplete: 'until the new package is complete',
  viewers: 'viewers',
  startAgain: 'start again',
  running: 'running transcode or package',
  leftAlone: 'left alone',
} as const;

// The one word for the state the server's metadataLocked field holds, in the
// header badge and in the edit dialog.
export const LOCKED = 'locked';

// The edit dialog's fact: what saving does to the fields it changes.
export const EDIT_FACTS = [{ name: 'changed fields', value: 'by hand' }] as const;

// The same of a katalog-manager without the fields' sources, where saving
// locks the title and enrichment leaves the four fields the edit sets.
export const LOCKING_EDIT_FACTS = [
  { name: 'after saving', value: LOCKED },
  { name: 'kept from enrichment', value: 'title, year, tagline, description' },
  { name: 'to undo', value: 'unlock' },
] as const;

// A title's fields, by name.
export const FIELD_WORDS = {
  title: 'title',
  sortTitle: 'sort title',
  originalTitle: 'original title',
  year: 'year',
  tagline: 'tagline',
  description: 'description',
  genres: 'genres',
  tags: 'tags',
  minAge: 'minimum age',
} as const;

// Where a field's value comes from, by the catalog's name of the source.
export const SOURCE_WORDS = {
  MANUAL: 'by hand',
  FILES: 'files',
  ENRICHMENT: 'enrichment',
  FILE_NAME: 'file name',
} as const;

// The fields' table and dialog: the columns, the button that gives a field
// back, and what stands at a field.
export const FIELD_ACTIONS = {
  field: 'field',
  value: 'value',
  source: 'source',
  giveBack: 'use the catalog’s value',
  giveBackOf: (field: string) => `use the catalog’s value for ${field}`,
  byCommas: 'separated by commas',
  notANumber: 'not a whole number',
  noAnswer: 'enrichment: no answer',
} as const;

// The identify form's fact: which of its two fields decides when both are
// filled.
export const IDENTIFY_FACT = { name: 'tmdb id', value: 'wins over title' } as const;

// The identify form's mark on the id field: the hint under it.
export const OPTIONAL = 'optional';

// Match by hand: the dialog, what it says of the file and of the match, its
// toasts and banners, and the banners of a title's page.
export const MATCH_WORDS = {
  matchByHand: 'match by hand',
  describeByHand: 'describe by hand',
  file: 'file',
  movie: 'movie',
  series: 'series',
  picture: 'picture',
  name: 'name',
  differs: 'differs',
  year: 'year',
  length: 'length',
  minutes: (n: number) => `${n} min`,
  episodes: 'episodes',
  viewers: 'viewers',
  titleOrId: 'title or id',
  search: 'search',
  id: (n: number) => `id ${n}`,
  matched: 'matched',
  inLibrary: 'in library',
  matches: 'matches',
  cancel: 'cancel',
  match: 'match',
  keyNotSet: 'key not set',
  openSettings: 'open settings',
  notLoaded: 'matches not loaded',
  notMatched: 'not matched',
  changed: 'match changed',
  reload: 'reload',
  tryAgain: 'try again',
  // the banner of a title that is not matched: the match, and how it stands
  unmatched: 'match not matched',
  byHand: 'match by hand',
  keptByHand: { name: 'kept by hand', value: 'after saving' },
  // what a save that failed could not save
  details: 'the details',
  // what is wrong with a match (K.C51): the choice and what each of its four
  // shows and does
  wrong: 'wrong',
  choices: { match: 'match', series: 'series', file: 'file', part: 'part', nothing: 'nothing' },
  missingAgain: 'missing again',
  answered: 'answered',
  removeFile: 'remove file',
  save: 'save',
  notSaved: 'not saved',
  matchRight: 'match right',
  fileAPart: 'file a part',
  fileRemoved: 'file removed',
} as const;

// Needs attention's third part (K.C51).
export const CHECK_WORDS = {
  heading: 'matches to check',
  showMore: (n: number) => `show ${n} more`,
} as const;

// What a status shows where it is outside the list its view knows: the term,
// never the server's raw name.
export const UNKNOWN_STATUS = 'unknown';

// An episode's state, the fixed list the series' episodes show. It shares its
// terms with a step's status where the meaning is the same (done, running,
// waiting, failed, not applicable); a failure in part is its own term.
export const EPISODE_STATES = ['done', 'running', 'waiting', 'failed', 'partly failed', 'not applicable', UNKNOWN_STATUS] as const;
export type EpisodeState = (typeof EPISODE_STATES)[number];

// The check's fact while it runs: its name and the status term, the same
// term as a step under way has (EPISODE_STATES).
export const CHECK_RUNNING = { name: 'check', value: 'running' } as const satisfies { name: string; value: (typeof EPISODE_STATES)[number] };

// The warning banner's fact for the rules the server does not judge: its
// name; the value is their count.
export const NOT_JUDGED = 'not judged';

// What a title waits for: the facts' names and the reasons.
export const WAIT_WORDS = {
  waiting: 'waiting',
  waitsFor: 'waits for',
  storage: 'storage',
  permission: 'permission',
  room: 'room',
  // a volume the step's worker has not mounted, by its name
  notMounted: (name: string) => `${name}: not mounted`,
  subtitleFile: 'subtitle file',
  record: 'record',
} as const;

// The view storages (section Storages): its columns, the states, its dialogs
// and toasts, and the fact of a title's storage.
export const STORAGE_WORDS = {
  heading: 'storages',
  name: 'name',
  state: 'state',
  newTitles: 'new titles',
  size: 'size',
  free: 'free',
  promised: 'promised',
  leavesFree: 'leaves free',
  whenFull: 'when full',
  titles: 'titles',
  connected: 'connected',
  nearlyFull: 'nearly full',
  full: 'full',
  away: 'away',
  yes: 'yes',
  no: 'no',
  wait: 'wait',
  edit: 'edit',
  remove: 'remove',
  removeStorage: 'remove storage',
  addStorage: 'add storage',
  volume: 'volume',
  cancel: 'cancel',
  save: 'save changes',
  added: 'Storage added',
  saved: 'Storage saved',
  removed: 'Storage removed',
  storage: 'storage',
  none: 'none',
  // at the field leaves free, for anything it can't take
  leaveFreeRange: 'a whole number from 1 to 50',
} as const;

// Moves between storages (section Moves between storages): the storages'
// columns, the dialog's plan, the table moves, and a title's move.
export const MOVE_WORDS = {
  finishedTitles: 'finished titles',
  stay: 'stay',
  toGo: 'to go',
  notMoved: 'not moved',
  titles: 'titles',
  size: 'size',
  free: 'free',
  fits: 'fits',
  yes: 'yes',
  no: 'no',
  heading: 'moves',
  storage: 'storage',
  state: 'state',
  title: 'title',
  from: 'from',
  to: 'to',
  waitsFor: 'waits for',
  done: 'done',
  copying: 'copying',
  checking: 'checking',
  waiting: 'waiting',
  moved: 'moved',
  stays: 'stays',
  endMove: 'end move',
  move: 'move',
  moveTitle: 'move title',
  movesTo: 'moves to',
  episodes: 'episodes',
  cancel: 'cancel',
  added: 'Move added',
  ended: 'Move ended',
} as const;

// A title's files: the columns, the kinds, and the diagnostics' two facts of
// the source.
export const FILE_WORDS = {
  kind: 'kind',
  storage: 'storage',
  path: 'path',
  // the one column of kind, storage and path in a box too narrow for all three
  file: 'file',
  sourceStorage: 'source storage',
  sourcePath: 'source path',
  original: 'original',
  package: 'package',
  trailer: 'trailer',
  deletedOriginal: 'deleted original',
  other: 'other',
  // what is in a file (K.C43)
  video: 'video',
  audio: 'audio',
  subtitles: 'subtitles',
  size: 'size',
  checked: 'checked',
  copied: 'copied',
  added: 'added',
  none: 'none',
  channels: 'channels',
  commentary: 'commentary',
  audioDescription: 'audio description',
  // a subtitle's kinds in the words of the tab subtitles (K.C16)
  cc: 'CC',
  foreignParts: 'foreign-language parts',
  signsSongs: 'signs and songs',
  lyrics: 'lyrics',
} as const;

// The view leftovers and the question before removing: what removals left
// behind.
export const LEFTOVER_WORDS = {
  heading: 'leftovers',
  title: 'title',
  removedOn: 'removed on',
  kind: 'kind',
  handoff: 'handoff',
  package: 'package',
  storage: 'storage',
  folder: 'folder',
  size: 'size',
  state: 'state',
  details: 'details',
  removable: 'removable',
  link: 'link',
  unreadable: 'unreadable',
  unknown: 'unknown',
  inUse: 'in use',
  original: 'original',
  restorable: 'can be taken in again',
  kept: 'kept by the removal',
  written: 'being written',
  notRead: 'not read',
  noLeftovers: 'no leftovers',
  remove: 'remove',
  dialog: 'remove leftovers',
  whatGoes: 'what goes',
  whatStays: 'what stays',
  nothing: 'nothing to remove',
  changed: 'folders changed',
  cancel: 'cancel',
  removed: 'removed',
  partly: 'partly removed',
  notRemoved: 'not removed',
  removedFolders: 'folders removed',
  keptFolder: 'kept',
  loading: 'loading',
} as const;

// The tracks table's package status: a package reported the track, or none did
// (only an admin's language names it).
export const TRACK_REPORT = { reported: 'reported', notReported: 'not reported' } as const;
// The tracks table's forced column: one of the YES_NO list.
export const YES_NO = { yes: 'yes', no: 'no' } as const;

// What a field says of a language code that is not three letters.
export const NOT_A_CODE = 'not a three-letter code';

export type ToastWord = (typeof TOASTS)[keyof typeof TOASTS];

// couldnt is a banner's words: the action and the thing, "couldn’t retry
// Transcode".
export function couldnt(action: string, thing: string): string {
  return `couldn’t ${action} ${thing}`;
}

// What a server's answer to an action says, as the action's verdict: done,
// or not, with the server's words kept for details.
export interface Answer {
  done: boolean;
  // the toast's words where done
  text: string;
  // the server's words, under details where not done
  details?: string | null;
  // not done, and the view says why itself (at a field): no banner
  quiet?: boolean;
  // done in part: the page's warning banner with its counts; the dialog closes.
  // An empty text where done is no toast (the view said it already).
  partly?: { text: string; facts: readonly { name: string; value: string }[] };
}

function said(status: string, message: string | null | undefined): string | null {
  return [status, message].filter((s) => s && s.trim()).join(': ') || null;
}

// enrichAnswer: katalog-manager answers an enrich or a match with a status;
// only "done" did it (not_found, failed and skipped did not).
export function enrichAnswer(r: { status: string; message?: string | null }, text: string): Answer {
  return { done: r.status.toLowerCase() === 'done', text, details: said(r.status, r.message) };
}

// The buckets of a series' rollup that are a fault in an episode; "ok" and
// "retired" are not.
const WRONG_EPISODES = ['no_package', 'stale', 'source_missing', 'lost', 'codec_mismatch', 'with_findings'];

// validateAnswer: a title that validates has the code "ok"; any other code is
// a finding, not a validation. A series is always "series", with one finding
// per bucket of its episodes (its message the rollup): it validates only
// where no bucket of a wrong episode holds one.
export function validateAnswer(r: { code: string; message?: string | null; findings?: readonly { code: string; message?: string | null }[] | null }): Answer {
  const code = r.code.toLowerCase();
  const wrong = (r.findings ?? []).some((f) => WRONG_EPISODES.includes(f.code) && Number(f.message) > 0);
  const done = code === 'ok' || (code === 'series' && !wrong);
  return { done, text: TOASTS.validated, details: said(r.code, r.message) };
}

// retryAnswer: a retry that took (retried) is done; one that didn't says why.
export function retryAnswer(retried: boolean, message: string | null | undefined): Answer {
  return { done: retried, text: TOASTS.retried, details: message || null };
}

// packageAnswer: queued, or already under way.
export function packageAnswer(r: { alreadyActive?: boolean | null; message?: string | null }): Answer {
  return { done: true, text: r.alreadyActive ? TOASTS.alreadyPackaging : TOASTS.packaging, details: r.message || null };
}
