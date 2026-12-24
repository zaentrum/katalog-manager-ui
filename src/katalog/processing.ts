// Pure helpers for the processing views (the processing tab, an item's step
// timeline, a series' structure): no React, no DOM, so `npm test` runs them
// under node as they are.
import { episodeLabel } from './people.ts';
import { fmtCount } from './numbers.ts';
import { fmtTime } from './status.ts';
import { FAILURE_FACTS, PARTLY_RETRIED, RUNNING_STEPS, TOASTS, UNKNOWN_STATUS, type Answer, type EpisodeState } from './words.ts';

/** The steps in the order the pipeline runs them, as katalog-manager knows
 *  them. */
export const STEP_ORDER = [
  'scan',
  'tmdb',
  'tidb',
  'chapter',
  'chromaprint',
  'blackframe',
  'silence',
  'subtitle',
  'transcode',
  'package',
] as const;

const STEP_LABELS: Record<string, string> = {
  scan: 'scan',
  tmdb: 'metadata',
  enrich: 'metadata',
  tidb: 'intro lookup',
  chapter: 'chapters',
  chromaprint: 'fingerprints',
  blackframe: 'black frames',
  silence: 'silence',
  subtitle: 'subtitles',
  transcode: 'transcode',
  package: 'package',
};

/** A step's short label; a step the console does not know keeps its name. */
export function stepLabel(step: string): string {
  return STEP_LABELS[step] ?? step;
}

/** The choices of a step filter: every step, then each in pipeline order. */
export function stepOptions(): { label: string; value: string }[] {
  return [{ label: 'all steps', value: '' }, ...STEP_ORDER.map((s) => ({ label: stepLabel(s), value: s }))];
}

/** steps in pipeline order; a step the console does not know comes after,
 *  by name. */
export function inPipelineOrder<T extends { step: string }>(steps: readonly T[]): T[] {
  const at = (s: string) => {
    const i = (STEP_ORDER as readonly string[]).indexOf(s);
    return i < 0 ? STEP_ORDER.length : i;
  };
  return [...steps].sort((a, b) => at(a.step) - at(b.step) || a.step.localeCompare(b.step));
}

/** A step as katalog-manager's processingSteps give it. */
export interface StepRun {
  step: string;
  status: string;
  attempts: number | null;
  failures: number;
  error: string | null;
  lastError: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  updatedAt: string | null;
  nextRetryAt: string | null;
  dispatchedAt: string | null;
  details?: string | null;
}

/** True when the console offers a Retry: the step failed. (katalog-manager
 *  also retries a step silent past its timeout, which its reaper turns into
 *  a failure soon after; it refuses a step running or waiting within it.) */
export function canRetry(s: { status: string }): boolean {
  return s.status === 'failed';
}

/** A step's failures in a row, of the attempts the policy gives when known:
 *  "2 of 3", or "2"; each count as the page's language writes it. */
export function attemptsText(failures: number, maxAttempts?: number | null, lang?: string): string {
  return maxAttempts ? `${fmtCount(failures, lang)} of ${fmtCount(maxAttempts, lang)}` : fmtCount(failures, lang);
}

/** How a retry of every failed step went, by katalog-manager's counts: "sent"
 *  where every step was, "partly" where some were and others not, "none"
 *  where it sent none. */
export function retryAllOutcome(r: { retried: number; notSent: number }): 'sent' | 'partly' | 'none' {
  if (r.retried <= 0) return 'none';
  return r.notSent > 0 ? 'partly' : 'sent';
}

/** The counts of a retry of every failed step, each a name and its value, a
 *  zero as "0"; and, where the server said why some were not sent, its words
 *  as "details". */
export function retryAllFacts(r: { retried: number; notSent: number; message?: string | null }): { name: string; value: string }[] {
  const said = r.message?.trim();
  return [
    { name: 'retried', value: fmtCount(r.retried) },
    { name: 'not sent', value: fmtCount(r.notSent) },
    ...(said ? [{ name: FAILURE_FACTS.details, value: said }] : []),
  ];
}

/** What the answer of a retry of every failed step is, the one choice of the
 *  view: none sent, a failure (the dialog's, or the page's once it was left),
 *  its reason under details; some sent and others not, done in part (the
 *  page's warning with the counts, the dialog closed); every one sent, done
 *  (a toast). */
export function retryAllAnswer(r: { retried: number; notSent: number; message?: string | null }): Answer {
  const how = retryAllOutcome(r);
  if (how === 'none') return { done: false, text: '', details: r.message?.trim() || null };
  if (how === 'partly') return { done: true, text: '', partly: { text: PARTLY_RETRIED, facts: retryAllFacts(r) } };
  return { done: true, text: TOASTS.retried };
}

/** What the retry-all dialog says, names and values: the failed steps it
 *  sends again, and the step they are of where the view is narrowed to one; a
 *  step a worker is still running is left alone. */
export function retryAllDialogFacts(failed: number, step: string | null): FactItem[] {
  return [
    ...(step ? [{ name: 'step', value: stepLabel(step) }] : []),
    { name: 'failed steps', value: fmtCount(failed) },
    { ...RUNNING_STEPS },
  ];
}

/** What names a failed step's item. itemType and year: the year is a movie's,
 *  from a katalog-manager that says it. */
export interface FailedItem {
  itemTitle: string;
  itemType?: string;
  year?: number | null;
  seriesTitle?: string | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
}

// the year tells two movies of one title apart; an episode's is its series'
function movieYear(f: FailedItem): string | null {
  return f.itemType === 'movie' && f.year != null ? String(f.year) : null;
}

/** A failed step's item, as the processing tab names it: an episode with its
 *  series and its place in it, a movie with its year, commas between:
 *  "Pioneer One, S01E02, Earthfall" (a name a screen reader reads with a
 *  pause, never a dot). */
export function failedTitle(f: FailedItem): string {
  const parts = [f.seriesTitle, episodeLabel(f.seasonNumber, f.episodeNumber), f.itemTitle].filter(
    (p): p is string => !!p && p.trim() !== '',
  );
  return [parts.join(', ') || '(untitled)', movieYear(f)].filter(Boolean).join(', ');
}

/** A failed step's item as facts, each its own place in the cell: the title,
 *  the series it belongs to and its place in it ("S12E104"), and a movie's
 *  year; null for a fact it has not (a movie has no series and no place). */
export function failedName(f: FailedItem): { title: string; series: string | null; place: string | null; year: string | null } {
  return {
    title: f.itemTitle.trim() || '(untitled)',
    series: f.seriesTitle?.trim() || null,
    place: episodeLabel(f.seasonNumber, f.episodeNumber) || null,
    year: movieYear(f),
  };
}

/** True when katalog-manager does not know a failed step's year (an older one
 *  refuses the field): the failed steps are read again without it. */
export function withoutYear(error: string | null | undefined): boolean {
  return !!error && /Cannot query field "year" on type "FailedStep"/.test(error);
}

/** The path of an item's page in the catalog app, from the base the console
 *  runs under: the management app ("/katalog-manage") links to the catalog
 *  app beside it ("/katalog"); the catalog app to itself. */
export function catalogItemHref(base: string, itemId: string): string {
  const b = base.replace(/\/+$/, '');
  const catalog = b.endsWith('-manage') ? b.slice(0, -'-manage'.length) : b;
  return `${catalog}/item/${encodeURIComponent(itemId)}`;
}

/** The path of a view of catalog admin, from the base the console runs
 *  under: the catalog app ("/katalog") links to catalog admin beside it
 *  ("/katalog-manage"); catalog admin to itself. */
export function adminViewHref(base: string, view: string): string {
  const b = base.replace(/\/+$/, '');
  const admin = b.endsWith('-manage') ? b : `${b}-manage`;
  return `${admin}/${view}`;
}

/** The counts of a step in the processing overview. */
export interface StepCounts {
  step: string;
  pending: number;
  inProgress: number;
  done: number;
  failed: number;
  skipped: number;
  notApplicable: number;
  retrying: number;
  stalled: number;
  timeoutSeconds: number;
}

/** The items a step holds, in all. */
export function stepTotal(c: StepCounts): number {
  return c.pending + c.inProgress + c.done + c.failed + c.skipped + c.notApplicable;
}

/** A length of time in seconds, in the largest unit that holds it whole:
 *  "30 s", "5 min", "2 h", "90 min". The one form of a duration on a screen. */
export function durationText(seconds: number): string {
  const s = Math.round(seconds);
  if (s > 0 && s % 86400 === 0) return `${s / 86400} d`;
  if (s > 0 && s % 3600 === 0) return `${s / 3600} h`;
  if (s > 0 && s % 60 === 0) return `${s / 60} min`;
  return `${s} s`;
}

/** A step's timeout in seconds, as a duration: "15 min", "2 h". */
export function timeoutText(seconds: number): string {
  return durationText(seconds);
}

/** The widths (px) of the failed-steps table at and below which its low
 *  columns (retry, next try) and then its medium ones (attempts, failed) drop
 *  under the row's title. Measured in the harness with the widest title the
 *  mock holds: every column drawn needs 699 px, title, step, attempts and
 *  failed need 499 px (the table's own width, not the screen's). */
export const FAILED_POPIN = { low: 700, medium: 500 } as const;

/** The same for the table of the steps' counts: skipped, n/a and timeout drop
 *  first (low), then retrying and stalled (medium). Measured as FAILED_POPIN is:
 *  every column drawn needs 625 px, without the low ones 454 px. The counts
 *  take the cell's own type since the design system's 0.11.0, so the table is
 *  wider than it was. */
export const STEPS_POPIN = { low: 626, medium: 455 } as const;

/** A name and its value, as the design system's Facts takes them; null is no
 *  value (a dash). */
export interface FactItem {
  name: string;
  value: string | null;
}

/** What the retry policy is, as facts: automatic retries on or off, and when
 *  on, the attempts in a row, the wait (from the first to the longest) and
 *  how often the service looks. A policy that cannot retry at all is no
 *  facts: the view says "retries unavailable", the reason under details. */
export function retryFacts(r: {
  automatic: boolean;
  maxAttempts: number;
  backoffSeconds: number;
  backoffMaxSeconds: number;
  intervalSeconds: number;
}): FactItem[] {
  if (!r.automatic) return [{ name: 'automatic retries', value: 'off' }];
  return [
    { name: 'automatic retries', value: 'on' },
    { name: 'attempts', value: fmtCount(r.maxAttempts) },
    { name: 'wait', value: `${durationText(r.backoffSeconds)} to ${durationText(r.backoffMaxSeconds)}` },
    { name: 'checked every', value: durationText(r.intervalSeconds) },
  ];
}

/** The terms of a step's status, from katalog-manager's (in_progress,
 *  pending, ...): one word or short term each. */
export const STEP_STATUSES = ['done', 'running', 'waiting', 'failed', 'skipped', 'not applicable'] as const;

const STEP_STATUS = {
  done: 'done',
  in_progress: 'running',
  pending: 'waiting',
  failed: 'failed',
  skipped: 'skipped',
  not_applicable: 'not applicable',
} as const satisfies Record<string, (typeof STEP_STATUSES)[number]>;

/** A step's status as the screen says it; a status the console does not know
 *  is "unknown", not its raw name. */
export function stepStatusText(status: string): (typeof STEP_STATUSES)[number] | typeof UNKNOWN_STATUS {
  return Object.hasOwn(STEP_STATUS, status) ? (STEP_STATUS as Record<string, (typeof STEP_STATUSES)[number]>)[status] : UNKNOWN_STATUS;
}

// A title's overall status, as katalog-manager's overall-status view sends it:
// pending, partial_failure, failed, processing, queued, complete,
// not_applicable. What it shares with a step's status is that list's (the
// same term for the same meaning); the rest is its own.
const EPISODE_STATE: Record<string, EpisodeState> = {
  pending: STEP_STATUS.pending,
  failed: STEP_STATUS.failed,
  not_applicable: STEP_STATUS.not_applicable,
  complete: STEP_STATUS.done,
  processing: STEP_STATUS.in_progress,
  queued: STEP_STATUS.pending,
  partial_failure: 'partly failed',
};

/** An episode's state as the screen says it, a term of EPISODE_STATES; a state
 *  the console does not know, or none, is "unknown". Also a title's own
 *  status in its header. */
export function episodeStateText(state: string | null | undefined): EpisodeState {
  return state && Object.hasOwn(EPISODE_STATE, state) ? EPISODE_STATE[state] : UNKNOWN_STATUS;
}

// A scan job's status, as the scan sends it: running, done, failed (and
// nothing else). Its terms are the step list's.
const SCAN_STATUS: Record<string, (typeof STEP_STATUSES)[number]> = {
  done: STEP_STATUS.done,
  running: STEP_STATUS.in_progress,
  failed: STEP_STATUS.failed,
};

/** A scan job's status as the screen says it, a term of the step statuses; a
 *  status the console does not know is "unknown", not its raw name. */
export function scanStatusText(status: string | null | undefined): (typeof STEP_STATUSES)[number] | typeof UNKNOWN_STATUS {
  return status && Object.hasOwn(SCAN_STATUS, status) ? SCAN_STATUS[status] : UNKNOWN_STATUS;
}

/** What a step's facts say of it, each a name and a value: the attempts
 *  that failed (of the policy's, when known), and the one time that belongs
 *  to its status: when its worker last reported (running), when it was sent
 *  (waiting), when it failed, when it finished. The retry and its next try
 *  of a failed step are the view's, as a status and a date. */
export function stepFacts(
  s: { status: string; failures: number; updatedAt: string | null; dispatchedAt: string | null; finishedAt: string | null },
  maxAttempts: number | null,
): FactItem[] {
  const facts: FactItem[] = [];
  if (s.failures > 0) facts.push({ name: 'attempts', value: attemptsText(s.failures, maxAttempts) });
  switch (s.status) {
    case 'in_progress':
      facts.push({ name: 'reported', value: s.updatedAt ? fmtTime(s.updatedAt) : null });
      break;
    case 'pending':
      if (s.dispatchedAt) facts.push({ name: 'sent', value: fmtTime(s.dispatchedAt) });
      break;
    default:
      if (s.finishedAt) facts.push({ name: s.status === 'failed' ? 'failed' : 'finished', value: fmtTime(s.finishedAt) });
  }
  return facts;
}

// ---- a series' structure

/** An episode as a series' structure lists it. */
export interface EpisodeRow {
  id: string;
  title: string;
  seasonNumber: number | null;
  episodeNumber: number | null;
  isPackaged: boolean;
  overallStatus: { overallStatus: string | null; failedCount?: number | null } | null;
}

/** A season of a series, with its episodes in order and how many are in
 *  each state. */
export interface Season {
  key: string;
  number: number | null;
  label: string;
  episodes: EpisodeRow[];
  states: Record<string, number>;
}

/** An episode's processing state: katalog-manager's overall status of its
 *  steps (complete, processing, queued, failed, partial_failure, pending,
 *  not_applicable), unknown without one. */
export function episodeState(e: EpisodeRow): string {
  return e.overallStatus?.overallStatus || 'unknown';
}

/** The seasons of a series' episodes: numbered seasons first, in order, then
 *  the specials (season 0), then the episodes without a season; each
 *  season's episodes by number (unnumbered last), then by title. */
export function seasonsOf(episodes: readonly EpisodeRow[]): Season[] {
  const by = new Map<string, Season>();
  for (const e of episodes) {
    const n = e.seasonNumber;
    const key = n == null ? 'none' : String(n);
    let s = by.get(key);
    if (!s) {
      s = {
        key,
        number: n,
        label: n == null ? 'no season' : n === 0 ? 'specials' : `season ${n}`,
        episodes: [],
        states: {},
      };
      by.set(key, s);
    }
    s.episodes.push(e);
    const st = episodeState(e);
    s.states[st] = (s.states[st] ?? 0) + 1;
  }
  const rank = (s: Season) => (s.number == null ? Number.MAX_SAFE_INTEGER : s.number === 0 ? Number.MAX_SAFE_INTEGER - 1 : s.number);
  const seasons = [...by.values()].sort((a, b) => rank(a) - rank(b));
  for (const s of seasons) {
    s.episodes.sort(
      (a, b) =>
        (a.episodeNumber ?? Number.MAX_SAFE_INTEGER) - (b.episodeNumber ?? Number.MAX_SAFE_INTEGER) ||
        a.title.localeCompare(b.title),
    );
  }
  return seasons;
}

/** The episode states that are work under way or waiting: the season's
 *  fact "in progress". */
const IN_PROGRESS = ['pending', 'queued', 'processing'] as const;

/** A season's facts: its episodes, and in which of four groups each one is,
 *  every episode in exactly one: done (complete), failed (a failed one, or
 *  one failed in part), in progress (pending, queued, processing) and other
 *  (not applicable, unknown, and any state not named here), so the four add
 *  up to the episodes. A zero is "0". */
export function seasonFacts(s: Season): FactItem[] {
  const done = s.states.complete ?? 0;
  const failed = (s.states.failed ?? 0) + (s.states.partial_failure ?? 0);
  const running = IN_PROGRESS.reduce((n, st) => n + (s.states[st] ?? 0), 0);
  return [
    { name: 'episodes', value: fmtCount(s.episodes.length) },
    { name: 'done', value: fmtCount(done) },
    { name: 'failed', value: fmtCount(failed) },
    { name: 'in progress', value: fmtCount(running) },
    { name: 'other', value: fmtCount(s.episodes.length - done - failed - running) },
  ];
}

/** A series' facts: how many episodes it holds and in how many seasons. */
export function seriesFacts(episodes: number, seasons: number): FactItem[] {
  return [
    { name: 'episodes', value: fmtCount(episodes) },
    { name: 'seasons', value: fmtCount(seasons) },
  ];
}
