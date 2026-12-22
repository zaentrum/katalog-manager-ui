// Pure helpers for the rules tab: the titles that break the rules the
// transcoder and the packager report, and processing them again through the
// re-encode queue. No React, no DOM, so `npm test` runs them under node as
// they are.
import { episodeLabel } from './people.ts';
import { failedTitle } from './processing.ts';
import { CHECK_RUNNING, FAILURE_FACTS, NOT_JUDGED, REASONS, ROW_WORDS, couldnt } from './words.ts';
import { fmtCount } from './numbers.ts';
import { fmtTime, statusState, type State } from './status.ts';
import { notCheckedHere, reasonOf } from './outcome.ts';

// ---- katalog-manager's libraryCompliance, as it answers it

export type ComplianceRule =
  | 'NOT_PACKAGED'
  | 'PACKAGING_FAILED'
  | 'OVER_BITRATE_CAP'
  | 'OVER_SIZE_CAP'
  | 'NO_SURROUND'
  | 'IMAGE_SUBTITLES_MISSING'
  | 'VIDEO_NOT_HEVC';
export type ComplianceKind = 'MOVIE' | 'EPISODE';
/** What processing a title again does to it, as katalog-manager tells it. */
export type ComplianceOutcome = 'REENCODE' | 'REPACKAGE' | 'FIRST_PACKAGE' | 'BLOCKED';
/** The orders katalog-manager sorts the report in. */
export type ComplianceSort = 'PACKAGE_SIZE' | 'ORIGINAL_SIZE' | 'SAVING' | 'VIDEO_BITRATE' | 'TITLE';

/** A setting a worker reported, as it names it: its value in words, and the
 *  raw config when the words aren't it ("source:hevc"). */
export interface RuleSetting {
  key: string;
  label: string;
  value: string;
  detail: string | null;
}
/** What a worker reported of its rules; null for a worker that never did. */
export interface WorkerRules {
  worker: string;
  version: string | null;
  reportedAt: string;
  rules: RuleSetting[];
}
export interface PipelineRules {
  transcoder: WorkerRules | null;
  packager: WorkerRules | null;
}
/** A rule a title breaks: katalog-manager's sentence, what it measured
 *  against the rule's limit, when it says, and the technical part (a tool's
 *  output, a codec's id). */
export interface ComplianceFinding {
  rule: ComplianceRule;
  text: string;
  measured: string | null;
  limit: string | null;
  detail: string | null;
}
export interface ComplianceRow {
  itemId: string;
  title: string;
  year: number | null;
  kind: ComplianceKind;
  seriesId: string | null;
  seriesTitle: string | null;
  season: number | null;
  episode: number | null;
  findings: ComplianceFinding[];
  originalBytes: number | null;
  packageBytes: number | null;
  estimatedBytes: number | null; // the package's size after, as the check estimates it under the rules
  queue: string | null; // queued | sent | done | failed: where the title stands in the re-encode queue
  queueReason: string | null; // why it waits or failed there, in a sentence
  queueDetail: string | null; // the technical part of that ("ffmpeg exited 1")
  reworkBlocked: string | null; // why processing it again can't help, a clause ("its file is a disc image"); null when it can
  resolution: string | null; // "3840×2160": the package's video, else the original's
  videoCodec: string | null; // "HEVC", "H.264"
  videoBitrate: number | null; // bit/s, the video's average, the package's else the original's
  videoBitrateEstimated: boolean; // the bit rate is worked out from the size and the duration
  bitrateCap: number | null; // bit/s, the transcoder's cap for the title's kind and height; null when not reported
  packageAudio: string | null; // "5.1 E-AC-3 + 2.0 AAC"
  originalAudio: string | null; // "7.1 TrueHD"
  outcome: ComplianceOutcome | null;
  evaluatedAt: string;
}
/** Of the titles of the filter's kind and search, whatever its rules, those
 *  that break a rule: how many, their packages now and estimated after over
 *  the same titles, those with an estimate, and how many have none; and
 *  whether the check holds the titles against the rule at all (evaluated:
 *  false while the worker whose rule it is hasn't reported, its counts 0). */
export interface ComplianceSummary {
  rule: ComplianceRule;
  titles: number;
  packageBytes: number;
  estimatedBytes: number | null;
  withoutEstimate: number;
  evaluated: boolean;
}
/** The totals over every title that matches the filter, not only a page:
 *  its packages now and estimated after over the same titles, and how many
 *  of them have no estimate; of the titles the queue would take, the set's
 *  fingerprint too, which a request for every match names back. */
export interface ComplianceTotals {
  titles: number;
  originalBytes: number;
  packageBytes: number;
  estimatedBytes: number | null;
  withoutEstimate: number;
  fingerprint?: string;
}
/** How the re-encode queue processes titles, as this installation is set:
 *  what becomes of an original once its new version is complete
 *  (library.originals: keep, or delete-after-package), how many titles it
 *  sends at once, and when. */
export interface ComplianceProcessing {
  originals: string;
  inflight: number | null;
  window: string | null;
}
/** The re-encode queue's titles by state, all of them. */
export interface ComplianceQueueCounts {
  queued: number;
  processing: number;
  processed: number;
  failed: number;
}
export interface ComplianceReport {
  rules: PipelineRules;
  notEvaluated: string[];
  evaluatedAt: string | null; // the oldest evaluation in the report; null when never evaluated
  evaluating: boolean;
  matching: ComplianceTotals;
  queueable: ComplianceTotals; // of those matching, the titles the queue would take: none it holds, none processing again can't help
  queue: ComplianceQueueCounts;
  processing: ComplianceProcessing | null;
  summary: ComplianceSummary[];
  rows: ComplianceRow[]; // the titles that break a rule, biggest package (then original) first
  nextCursor: string | null;
}
/** A title the queue didn't take, and why. */
export interface ComplianceSkip {
  itemId: string;
  title: string;
  reason: string;
}
/** What queueRework and queueReworkMatching answer: the counts, and each
 *  in katalog-manager's words, null where there is nothing to say. */
export interface ComplianceQueued {
  queued: number;
  alreadyQueued: number;
  skipped: number;
  skippedTitles: ComplianceSkip[];
  message: string;
  queuedText: string | null; // "12 titles queued to be processed again"
  alreadyText: string | null; // "3 titles already in the queue"
  notQueuedText: string | null; // "2 titles weren’t queued: …", "Nothing was queued: …"
}

// ---- words and numbers

/** The titles of a kind, counted: "1 movie", "230 movies", "12 titles". */
export function titlesOf(kind: ComplianceKind | '', n: number): string {
  const [one, many] = kind === 'MOVIE' ? ['movie', 'movies'] : kind === 'EPISODE' ? ['episode', 'episodes'] : ['title', 'titles'];
  return `${fmtCount(n)} ${n === 1 ? one : many}`;
}

// ---- the rules

/** The rules in the order the tab lists them: the packaging first, then the
 *  transcoder's, then the packager's. */
export const RULE_ORDER: readonly ComplianceRule[] = [
  'NOT_PACKAGED',
  'PACKAGING_FAILED',
  'OVER_BITRATE_CAP',
  'OVER_SIZE_CAP',
  'VIDEO_NOT_HEVC',
  'NO_SURROUND',
  'IMAGE_SUBTITLES_MISSING',
];

// The rules' tags, short and technical, in the monospace voice, the same in
// the table, the summary, the filter and the details; names keep their case.
const RULE_TAGS: Record<ComplianceRule, string> = {
  NOT_PACKAGED: 'not packaged',
  PACKAGING_FAILED: 'packaging failed',
  OVER_BITRATE_CAP: 'bit rate > cap',
  OVER_SIZE_CAP: 'size > cap',
  VIDEO_NOT_HEVC: 'not HEVC',
  NO_SURROUND: 'no surround',
  IMAGE_SUBTITLES_MISSING: 'image subs missing',
};

/** A rule's tag: "bit rate > cap", "not HEVC". A rule the console does not
 *  know reads as its name. */
export function ruleTag(rule: string): string {
  return RULE_TAGS[rule as ComplianceRule] ?? rule.toLowerCase().replace(/_/g, ' ');
}

/** xs in RULE_ORDER; a rule the console does not know comes after, by name. */
export function inRuleOrder<T extends { rule: string } | string>(xs: readonly T[]): T[] {
  const name = (x: T) => (typeof x === 'string' ? x : x.rule);
  const at = (x: T) => {
    const i = (RULE_ORDER as readonly string[]).indexOf(name(x));
    return i < 0 ? RULE_ORDER.length : i;
  };
  return [...xs].sort((a, b) => at(a) - at(b) || name(a).localeCompare(name(b)));
}

// ---- the filter

export interface ComplianceFilter {
  kind: ComplianceKind | ''; // '' is movies and episodes
  rules: ComplianceRule[]; // none is every rule
  search: string;
}

export const DEFAULT_FILTER: ComplianceFilter = { kind: 'MOVIE', rules: [], search: '' };
/** The filter once "clear all" has cleared it: every kind, rule and title. */
export const CLEARED_FILTER: ComplianceFilter = { kind: '', rules: [], search: '' };

/** The choices of the kind filter, the one that filters nothing first. */
export const KIND_OPTIONS: { label: string; value: ComplianceKind | '' }[] = [
  { label: 'all', value: '' },
  { label: 'movies', value: 'MOVIE' },
  { label: 'episodes', value: 'EPISODE' },
];

/** The filter as libraryCompliance and queueReworkMatching take it. */
export function filterVariables(f: ComplianceFilter): {
  kind: ComplianceKind | null;
  rules: ComplianceRule[] | null;
  search: string | null;
} {
  return {
    kind: f.kind || null,
    rules: f.rules.length ? inRuleOrder(f.rules) : null,
    search: f.search.trim() || null,
  };
}

/** The same for two filters that ask for the same titles. */
export function filterKey(f: ComplianceFilter): string {
  return JSON.stringify(filterVariables(f));
}

/** True while anything filters: a kind, a rule or a search. "clear all"
 *  works then. */
export function isFiltering(f: ComplianceFilter): boolean {
  return filterKey(f) !== filterKey(CLEARED_FILTER);
}

/** The filter bar's count while something filters: what is left of every
 *  title that breaks a rule, "230 of 279"; nothing while nothing filters
 *  (the table's heading counts them), or while every title isn't known. */
export function countText(left: number, all: number | null | undefined, filtering: boolean): string {
  if (!filtering || all == null) return '';
  return `${fmtCount(left)} of ${fmtCount(all)}`;
}

/** True when the list shows the titles of this rule alone. */
export function isOnlyRule(rules: readonly ComplianceRule[], rule: ComplianceRule): boolean {
  return rules.length === 1 && rules[0] === rule;
}

/** The rules after a rule of the summary is picked: that rule alone, or
 *  every rule again when it was the one shown. */
export function pickRule(rules: readonly ComplianceRule[], rule: ComplianceRule): ComplianceRule[] {
  return isOnlyRule(rules, rule) ? [] : [rule];
}

/** How many of the summary's titles have no estimate, each title once
 *  whatever rules it breaks: the report's own count while the filter (its
 *  rules) names no rule; while it names some, that of the read beside the
 *  report of every rule's titles (everyRule), as the summary is; null
 *  without that read. */
export function summaryWithoutEstimate(
  rules: readonly ComplianceRule[] | null | undefined,
  matching: Pick<ComplianceTotals, 'withoutEstimate'>,
  everyRule: Pick<ComplianceTotals, 'withoutEstimate'> | null | undefined,
): number | null {
  return rules?.length ? (everyRule?.withoutEstimate ?? null) : matching.withoutEstimate;
}

/** The words of the by-rule table's scope facts. */
export const SCOPE_WORDS = { kind: 'kind', search: 'search' } as const;

/** What narrows the by-rule table, beside its heading: kind → the chosen
 *  kind's word, search → the text typed. The table reads the report of the
 *  filter's kind and search, so its counts are for these titles alone. None
 *  while neither narrows it. */
export function scopeFacts(kind: ComplianceKind | '', search: string): { name: string; value: string }[] {
  const facts: { name: string; value: string }[] = [];
  const word = kind ? KIND_OPTIONS.find((k) => k.value === kind)?.label : '';
  if (word) facts.push({ name: SCOPE_WORDS.kind, value: word });
  const text = search.trim();
  if (text) facts.push({ name: SCOPE_WORDS.search, value: text });
  return facts;
}

/** The name of the fact of the titles with no estimate, in the summary and in
 *  the confirm. */
export const WITHOUT_ESTIMATE = 'without estimate';

/** The fact under the summary while its packages now and after leave out
 *  titles with no estimate: without estimate → 3, of n, the titles counted
 *  once (summaryWithoutEstimate); none while no rule's row counts one, or n
 *  isn't known. */
export function summaryNote(summary: readonly ComplianceSummary[], n: number | null | undefined): { name: string; value: string }[] {
  if (n == null || n <= 0 || !summary.some((s) => s.withoutEstimate > 0)) return [];
  return [{ name: WITHOUT_ESTIMATE, value: fmtCount(n) }];
}

/** The summary's rules the check holds the titles against: a rule it can't
 *  check yet (evaluated: false, while its worker hasn't reported, as the
 *  banner says) is left out, as its 0 would read as checked and none broken;
 *  it comes back with its count once the worker reports. */
export function checkedSummary(summary: readonly ComplianceSummary[]): ComplianceSummary[] {
  return summary.filter((s) => s.evaluated);
}

/** The rules the filter offers, in the tab's order: every rule but those the
 *  summary says the check can't hold the titles against yet. */
export function checkedRules(summary: readonly ComplianceSummary[] | null | undefined): ComplianceRule[] {
  const off = new Set((summary ?? []).filter((s) => !s.evaluated).map((s) => s.rule));
  return RULE_ORDER.filter((rule) => !off.has(rule));
}

/** The rules ticked, less those the filter no longer offers (checkedRules):
 *  the same array while it offers them all, so nothing is read again. */
export function keepChecked(rules: ComplianceRule[], checked: readonly ComplianceRule[]): ComplianceRule[] {
  const kept = rules.filter((r) => checked.includes(r));
  return kept.length === rules.length ? rules : kept;
}

// ---- the rows

/** A row's title as the list names it: a movie with its year, "Vellmar
 *  Station (2019)"; an episode with its series and its place in it,
 *  "Pellam Bay, S01E02, Chapter 2". */
export function rowTitle(r: Pick<ComplianceRow, 'title' | 'year' | 'kind' | 'seriesTitle' | 'season' | 'episode'>): string {
  if (r.kind === 'EPISODE') {
    return failedTitle({ itemTitle: r.title, seriesTitle: r.seriesTitle, seasonNumber: r.season, episodeNumber: r.episode });
  }
  const title = r.title.trim() || '(untitled)';
  return r.year != null ? `${title} (${r.year})` : title;
}

/** A row's title as the table's first column names it: a movie with its
 *  year, "Vellmar Station (2019)"; an episode by its series, "Pellam Bay";
 *  its place in the series is rowPlace's, a place of its own. */
export function rowName(r: Pick<ComplianceRow, 'title' | 'year' | 'kind' | 'seriesTitle' | 'season' | 'episode'>): string {
  if (r.kind !== 'EPISODE') return rowTitle(r);
  const series = r.seriesTitle?.trim();
  if (series) return series;
  return rowPlace(r) ? r.title.trim() || '(untitled)' : rowTitle(r);
}

/** An episode's place in its series, "S01E02", shown apart from its name; null
 *  for a movie and for an episode that says none. */
export function rowPlace(r: Pick<ComplianceRow, 'kind' | 'season' | 'episode'>): string | null {
  if (r.kind !== 'EPISODE') return null;
  return episodeLabel(r.season, r.episode) || null;
}

/** A finding in words, as the row's details give it: katalog-manager's
 *  sentence; without one, what was measured against the rule's limit. */
export function findingText(f: Pick<ComplianceFinding, 'text' | 'measured' | 'limit'>): string {
  const text = f.text.trim();
  if (text) return text;
  return [f.measured?.trim(), f.limit?.trim() ? `limit ${f.limit.trim()}` : ''].filter((x): x is string => !!x).join(', ');
}

const CAP_RULES: readonly string[] = ['OVER_BITRATE_CAP', 'OVER_SIZE_CAP', 'VIDEO_NOT_HEVC'];

const OUTCOME_TAGS: Record<ComplianceOutcome, string> = {
  REENCODE: 're-encode',
  REPACKAGE: 'repackage',
  FIRST_PACKAGE: 'package',
  BLOCKED: 'blocked',
};

/** What processing a title again does to it, as a tag: katalog-manager's
 *  outcome, "re-encode", "repackage", "package", or "blocked" for a
 *  title processing again can't help. A server that tells no outcome gets
 *  one from the rules the title breaks: packaged for the first time when it
 *  never was, re-encoded over a cap of the transcoder's, packaged again
 *  otherwise (a failed packaging with a package too); '' for rules the
 *  console does not know. */
export function outcomeTag(r: Pick<ComplianceRow, 'findings' | 'packageBytes' | 'reworkBlocked' | 'outcome'>): string {
  if (isBlocked(r)) return OUTCOME_TAGS.BLOCKED;
  if (r.outcome && OUTCOME_TAGS[r.outcome]) return OUTCOME_TAGS[r.outcome];
  const rules = new Set<string>(r.findings.map((f) => f.rule));
  const packaged = r.packageBytes != null && r.packageBytes > 0;
  if (rules.has('NOT_PACKAGED')) return OUTCOME_TAGS.FIRST_PACKAGE;
  if (CAP_RULES.some((c) => rules.has(c))) return OUTCOME_TAGS.REENCODE;
  if (rules.has('PACKAGING_FAILED')) return packaged ? OUTCOME_TAGS.REPACKAGE : OUTCOME_TAGS.FIRST_PACKAGE;
  if (rules.has('NO_SURROUND') || rules.has('IMAGE_SUBTITLES_MISSING')) return OUTCOME_TAGS.REPACKAGE;
  return '';
}

/** A bit rate as the table writes it, in Mbit/s with one decimal and no
 *  trailing zero, kbit/s below 1 Mbit/s: "34.8 Mbit/s", "8 Mbit/s"; '—' for
 *  none. */
export function fmtBitrate(bps: number | null | undefined): string {
  if (bps == null || !Number.isFinite(bps) || bps <= 0) return '—';
  if (bps < 1e6) return `${Math.max(1, Math.round(bps / 1e3))}${NBSP}kbit/s`;
  return tenths(bps / 1e6, 'Mbit/s');
}

/** A row's measured bit rate, one worked out from the size and the duration
 *  marked: "≈ 34.8 Mbit/s". */
export function bitrateText(r: Pick<ComplianceRow, 'videoBitrate' | 'videoBitrateEstimated'>): string {
  const rate = fmtBitrate(r.videoBitrate);
  return r.videoBitrateEstimated && rate !== '—' ? `≈${NBSP}${rate}` : rate;
}

/** A package's audio as the table writes it, a track a line, those after
 *  the first with the "+" that joins them: "5.1 E-AC-3", "+ 2.0 AAC"; '—'
 *  for none. */
export function audioLines(audio: string | null | undefined): string[] {
  const tracks = (audio ?? '').split('+').map((t) => t.trim()).filter(Boolean);
  return tracks.length ? tracks.map((t, i) => (i ? `+ ${t}` : t)) : ['—'];
}

/** What processing a title again frees, as the check estimates it: its
 *  package less its size after, as katalog-manager sorts by it; less than
 *  nothing where the package may grow (H.264 re-encoded up to the cap, a
 *  track added); null when either isn't known. */
export function savingBytes(r: Pick<ComplianceRow, 'packageBytes' | 'estimatedBytes'>): number | null {
  if (r.packageBytes == null || r.estimatedBytes == null || r.packageBytes <= 0 || r.estimatedBytes <= 0) return null;
  return r.packageBytes - r.estimatedBytes;
}

/** A size that may be less than nothing, with its sign (U+2212): "64.6 GB",
 *  "−1.5 GB"; '—' for none. */
export function signedSizeText(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return n < 0 ? `−${fmtBytes(-n)}` : fmtBytes(n);
}

/** The headers of the estimates, marked once, there, and not in their
 *  cells, the mark kept with its word. No tip sentence: the mark says it. */
export const ESTIMATE = {
  after: '≈\u00a0after',
  saving: '≈\u00a0saving',
};

/** rows, then those of more not among them (a page loaded after). */
export function appendRows(rows: readonly ComplianceRow[], more: readonly ComplianceRow[]): ComplianceRow[] {
  const seen = new Set(rows.map((r) => r.itemId));
  return [...rows, ...more.filter((r) => !seen.has(r.itemId))];
}

/** The titles table's box: the id the skip link leads to, which the box
 *  carries. */
export const TITLES_ID = 'rules-titles';

/** What the view holds of its reads: the report, the rows and the filter
 *  they were read with (they travel together), and the error of the last
 *  read, if it failed. */
export interface ReportRead {
  report: ComplianceReport | null;
  rows: ComplianceRow[];
  filter: ComplianceFilter | null;
  unestimated: number | null;
  error: unknown;
  loadedAt: number | null;
}

export const NO_READ: ReportRead = { report: null, rows: [], filter: null, unestimated: null, error: null, loadedAt: null };

/** A read that answered: its report, its rows and the filter it was read
 *  with replace the old; the error goes. */
export function readLanded(answer: {
  report: ComplianceReport;
  rows: ComplianceRow[];
  filter: ComplianceFilter;
  unestimated: number | null;
  at: number;
}): ReportRead {
  return { report: answer.report, rows: answer.rows, filter: answer.filter, unestimated: answer.unestimated, error: null, loadedAt: answer.at };
}

/** A read that failed: the rows, the report and the filter stay as they
 *  were (so does the selection); only the error is new. */
export function readFailed(prev: ReportRead, error: unknown): ReportRead {
  return { ...prev, error };
}

/** True where the rows held are the whole list as one read found it: a report
 *  with no next page, not being checked, and every row held its own. Rows
 *  added a page at a time are not: a title may have moved to a page already
 *  read. Only then may a title the read lacks be taken to have left the list.
 *  `notEvaluated` is not looked at: its lines include standing notes, which
 *  would never go (a rule not checked at all is the selection's to see). */
export function wholeList(
  r: Pick<ComplianceReport, 'nextCursor' | 'evaluating' | 'rows'> | null,
  held: readonly ComplianceRow[],
): boolean {
  return !!r && !r.nextCursor && !r.evaluating && r.rows.length === held.length;
}

// ---- the re-encode queue

/** True for a title the queue holds, waiting or under way: it can't be
 *  ticked or processed again. One done or failed can. */
export function inQueue(queue: string | null | undefined): boolean {
  return queue === 'queued' || queue === 'sent';
}

/** Why processing a title again can't help, as katalog-manager says it, a
 *  clause ("its file is a disc image"); null when it can, or when it says
 *  no reason. */
export function blockedReason(r: Pick<ComplianceRow, 'reworkBlocked'>): string | null {
  return r.reworkBlocked?.trim().replace(/\.$/, '') || null;
}

/** True for a title processing again can't help: the server's reason, or
 *  its outcome. */
export function isBlocked(r: Pick<ComplianceRow, 'reworkBlocked' | 'outcome'>): boolean {
  return !!blockedReason(r) || r.outcome === 'BLOCKED';
}

/** True for a title that can be ticked and processed again: the queue
 *  doesn't hold it, and processing it again can help. */
export function canProcess(r: Pick<ComplianceRow, 'queue' | 'reworkBlocked' | 'outcome'>): boolean {
  return !inQueue(r.queue) && !isBlocked(r);
}

/** The names of a row's checkbox and of its button: what each does, and,
 *  for a title processing again can't help, that it is "blocked", once in
 *  each name (the row's name is the checkbox's and the details button's). The reason is the first line of
 *  the row's details, not in the name. row is the row's name the data
 *  table puts into its checkbox's, "select {row}". */
export function rowControlNames(
  r: Pick<ComplianceRow, 'title' | 'year' | 'kind' | 'seriesTitle' | 'season' | 'episode' | 'reworkBlocked' | 'outcome'>,
): { row: string; process: string } {
  const title = rowTitle(r);
  const blocked = isBlocked(r);
  return {
    row: blocked ? `${title}, ${ROW_WORDS.blocked}` : title,
    process: blocked ? `process again: ${title}, ${ROW_WORDS.blocked}` : `process again: ${title}`,
  };
}

/** A row's status: the design system's Status as the table draws it (its
 *  state and the status vocabulary's word), queued, processing, or needs
 *  attention when its processing failed; none otherwise. A status holds one
 *  word and no reason: the reason is queueReason's, in the row's details. A
 *  title processed and within the rules leaves the list, so there is no
 *  lasting "done". */
export function rowStatus(queue: string | null | undefined): { state: 'information' | 'warning'; text: string } | null {
  switch (queue) {
    case 'queued':
      return { state: 'information', text: 'queued' };
    case 'sent':
      return { state: 'information', text: 'processing' };
    case 'failed':
      return { state: 'warning', text: 'needs attention' };
    default:
      return null;
  }
}

/** The queue's reason for a row's status, as katalog-manager says it: what
 *  the title waits for, or why it failed ("It is waiting for the transcoder.",
 *  "The transcoder failed."); null for none, and where the row has no
 *  status. It is the server's own words: only ever under the row's details,
 *  never as a status. */
export function queueReason(queue: string | null | undefined, reason?: string | null): string | null {
  if (!rowStatus(queue)) return null;
  return reason?.trim() || null;
}

/** A line of a row's details: what it is about (a rule's tag, "blocked",
 *  "status", "original audio"), the words, and the technical part. */
export interface DetailLine {
  label: string;
  text: string;
  detail: string | null;
}

/** A row's details, what the table's columns don't say: each finding in
 *  katalog-manager's words with its technical part (a tool's output, a
 *  codec's id), by its rule's tag; why processing it again can't help; the
 *  queue's reason and its technical part, each a fact of its own; and the
 *  original's audio. */
export function rowDetails(
  r: Pick<ComplianceRow, 'findings' | 'queue' | 'queueReason' | 'queueDetail' | 'reworkBlocked' | 'outcome' | 'originalAudio'>,
): DetailLine[] {
  // why it can't be processed again comes first: it is what a row that
  // can't be ticked leaves the reader asking
  const reason = blockedReason(r);
  // with none told, the status column says it and no line is left empty
  const lines: DetailLine[] = reason ? [{ label: ROW_WORDS.blocked, text: reason, detail: null }] : [];
  lines.push(
    ...inRuleOrder(r.findings).map((f) => ({
      label: ruleTag(f.rule),
      text: findingText(f),
      detail: f.detail?.trim() || null,
    })),
  );
  const why = queueReason(r.queue, r.queueReason);
  const queued = rowStatus(r.queue) ? r.queueDetail?.trim() || null : null;
  // the status is a term of the fixed list (the column's); the server's words
  // for it are under its details; the technical part is a fact of its own
  const status = rowStatus(r.queue);
  if (status && why) lines.push({ label: 'status', text: status.text, detail: why });
  if (queued) lines.push({ label: 'status detail', text: '', detail: queued });
  const audio = r.originalAudio?.trim();
  if (audio) lines.push({ label: 'original audio', text: audio, detail: null });
  return lines;
}

/** The queue's counts as facts, each a name and its count in the state its
 *  status has; a zero is "0", so all four always stand. */
export function queueFacts(q: ComplianceQueueCounts): { name: string; count: string; state: 'information' | 'warning' | null }[] {
  return [
    { name: 'queued', count: fmtCount(q.queued), state: q.queued ? 'information' : null },
    { name: 'processing', count: fmtCount(q.processing), state: q.processing ? 'information' : null },
    { name: 'needs attention', count: fmtCount(q.failed), state: q.failed ? 'warning' : null },
    { name: 'processed again', count: fmtCount(q.processed), state: null },
  ];
}

// ---- the selection

/** The titles ticked: rows, kept as they were when ticked (a filter may hide
 *  them since), or every title that matches the filter whose key it holds,
 *  the rows not loaded too. */
export type Selection =
  // left: the ticked rows the reads dropped since the person last changed the
  // selection, because the list no longer holds them; absent for none. With
  // nothing ticked any more, also until the next filter or send (acted)
  | { mode: 'rows'; rows: readonly ComplianceRow[]; left?: number }
  | { mode: 'matching'; key: string };

export const NO_SELECTION: Selection = { mode: 'rows', rows: [] };

/** What changes the selection. `loaded` and `rows` are the rows the list
 *  shows. */
export type SelectionAction =
  | { type: 'row'; row: ComplianceRow; on: boolean; loaded: readonly ComplianceRow[] }
  | { type: 'page'; on: boolean; rows: readonly ComplianceRow[] }
  | { type: 'matching'; key: string }
  | { type: 'clear' }
  | { type: 'filter'; key: string }
  | { type: 'loaded'; rows: readonly ComplianceRow[]; filter?: ComplianceFilter; complete?: boolean; unchecked?: readonly ComplianceRule[] }
  // the person changed the filter, or sent titles to be processed again
  | { type: 'acted' }
  | { type: 'table'; next: ReadonlySet<string>; loaded: readonly ComplianceRow[] };

// a row that can be ticked: one the queue doesn't hold, that processing
// again can help
const pickable = canProcess;

// a title every rule of which is not checked now is out of the list for that
// reason: the report's lack of it says nothing of the title
function onlyUnchecked(r: ComplianceRow, unchecked: readonly ComplianceRule[] = []): boolean {
  return r.findings.length > 0 && r.findings.every((f) => unchecked.includes(f.rule));
}

/** The selection after a:
 *  - a row ticked or not (one the queue holds, or that processing again
 *    can't help, can't be);
 *  - the header checkbox: every row shown that can be ticked, or, pressed
 *    while it shows a tick, none;
 *  - every title that matches the filter;
 *  - none (clear, and a finished action);
 *  - a change of the filter: ticked rows stay ticked, hidden or not, and
 *    every match of another filter is no selection any more;
 *  - rows read again: a ticked row is kept as it is now, and drops out once
 *    the queue holds it or processing it again can't help; one the whole
 *    list (complete) no longer holds, that the filter doesn't leave out,
 *    is gone: it drops out too, and is counted in `left`. It is not ticked
 *    again if it comes back. A row a filter hides, any row while more
 *    rows are still to load, and a row whose every finding is of a rule not
 *    checked now (unchecked), stays;
 *  - a change of the filter or a send by the person (acted): with nothing
 *    ticked, `left` goes;
 *  - the data table's new selection of the rows shown (next): every change
 *    it asks for, as selectionActions reads it.
 *  A row unticked while every match is ticked leaves the other rows shown. */
export function select(s: Selection, a: SelectionAction): Selection {
  switch (a.type) {
    case 'row': {
      if (!pickable(a.row)) return s;
      if (s.mode === 'matching') {
        return a.on ? s : { mode: 'rows', rows: a.loaded.filter((r) => pickable(r) && r.itemId !== a.row.itemId) };
      }
      const rest = s.rows.filter((r) => r.itemId !== a.row.itemId);
      return { mode: 'rows', rows: a.on ? [...rest, a.row] : rest };
    }
    case 'page': {
      if (!a.on) return NO_SELECTION;
      const kept = s.mode === 'rows' ? s.rows : [];
      const ids = new Set(kept.map((r) => r.itemId));
      return { mode: 'rows', rows: [...kept, ...a.rows.filter((r) => pickable(r) && !ids.has(r.itemId))] };
    }
    case 'matching':
      return { mode: 'matching', key: a.key };
    case 'clear':
      return NO_SELECTION;
    case 'filter':
      return s.mode === 'matching' && s.key !== a.key ? NO_SELECTION : s;
    case 'acted':
      return s.mode === 'rows' && s.left && s.rows.length === 0 ? NO_SELECTION : s;
    case 'loaded': {
      if (s.mode === 'matching') return s;
      const now = new Map(a.rows.map((r) => [r.itemId, r]));
      let changed = false;
      let left = 0;
      const rows = s.rows.flatMap((r) => {
        const n = now.get(r.itemId);
        if (!n) {
          // the whole list was read and the filter doesn't leave the row
          // out: the data changed, the title is gone. With rows still to
          // load, or a filter that hides it, it may only be out of sight.
          if (a.complete && a.filter && filterJudges(a.filter, r) === 'in' && !onlyUnchecked(r, a.unchecked)) {
            left++;
            return [];
          }
          return [r];
        }
        if (n === r) return [r];
        changed = true;
        return pickable(n) ? [n] : [];
      });
      // the count adds up: each read that drops adds to it, until the person
      // changes the selection
      if (left) return { mode: 'rows', rows, left: (s.left ?? 0) + left };
      // a read that drops none leaves the count of those that did
      return changed ? { mode: 'rows', rows, ...(s.left ? { left: s.left } : {}) } : s;
    }
    case 'table':
      return selectionActions(s, a.loaded, a.next).reduce(select, s);
  }
}

export function isSelected(s: Selection, row: ComplianceRow): boolean {
  if (!pickable(row)) return false;
  return s.mode === 'matching' || s.rows.some((r) => r.itemId === row.itemId);
}

/** How many titles are ticked: every match counts all that match and that
 *  the queue would take (queueable: none it holds already, none processing
 *  again can't help). */
export function selectedCount(s: Selection, queueable: number): number {
  return s.mode === 'matching' ? queueable : s.rows.length;
}

/** True for a title the filter leaves out, by what the row itself says: its
 *  kind, its findings against the rules picked, its name against the
 *  search (the series' name and the title's, in any case). A ticked row the
 *  read lacks is judged by what it said when ticked: its kind and its name
 *  don't change; its findings may have, so a row the rules filter hides by
 *  its old findings, that the data has since moved, counts as hidden by
 *  the filter until the filter is cleared. */
export function leavesOut(f: ComplianceFilter, r: Pick<ComplianceRow, 'kind' | 'findings' | 'title' | 'seriesTitle'>): boolean {
  return filterJudges(f, r) === 'out';
}

// A letter the browser and the server lower-case alike: ASCII, an umlaut, or
// one with no case at all (a digit, a mark, a character of a script without
// case). Any other cased letter (ß, İ, ς, é, …) the server's database may
// lower-case differently from the browser, by its locale.
const UMLAUTS = 'äöüÄÖÜ';
function lowersAlike(text: string): boolean {
  return [...text].every((ch) => (ch.codePointAt(0) ?? 0) < 128 || UMLAUTS.includes(ch) || ch.toLowerCase() === ch.toUpperCase());
}

/** What a filter does with a title, by what the row itself says: leaves it
 *  out, keeps it, or can't be known, where the search reads a title (or a
 *  search) with a letter the server may lower-case other than the browser
 *  does and the kind and the rules don't leave it out already. */
export function filterJudges(
  f: ComplianceFilter,
  r: Pick<ComplianceRow, 'kind' | 'findings' | 'title' | 'seriesTitle'>,
): 'out' | 'in' | 'unknown' {
  if (f.kind && r.kind !== f.kind) return 'out';
  if (f.rules.length && !r.findings.some((x) => f.rules.includes(x.rule))) return 'out';
  const q = f.search.trim();
  if (!q) return 'in';
  const series = r.seriesTitle ?? '';
  const lower = q.toLowerCase();
  // the server's reading: the title's name alone or its series' name alone
  const found = r.title.toLowerCase().includes(lower) || series.toLowerCase().includes(lower);
  // a title the search finds in the browser's reading, letter for letter, is
  // found by the server too only where both lower-case alike
  return lowersAlike(q) && lowersAlike(r.title) && lowersAlike(series) ? (found ? 'in' : 'out') : 'unknown';
}

/** The ticked rows the list doesn't show because a filter leaves them out.
 *  A ticked title the filter keeps, but that is further down the list than
 *  the rows loaded (another sort, rows not yet shown), is not counted. null
 *  where it can't be known: a search and a title with a letter the server
 *  may lower-case other than the browser does, on a title no other filter
 *  leaves out; the fact is left out then. */
export function hiddenCount(s: Selection, loaded: readonly ComplianceRow[], f: ComplianceFilter): number | null {
  if (s.mode === 'matching') return 0;
  const shown = new Set(loaded.map((r) => r.itemId));
  const gone = s.rows.filter((r) => !shown.has(r.itemId)).map((r) => filterJudges(f, r));
  return gone.includes('unknown') ? null : gone.filter((j) => j === 'out').length;
}

/** The header checkbox: none of the rows shown that can be ticked are
 *  ticked, some, or all. */
export function pageState(s: Selection, loaded: readonly ComplianceRow[]): 'none' | 'some' | 'all' {
  const can = loaded.filter(pickable);
  if (can.length === 0) return 'none';
  if (s.mode === 'matching') return 'all';
  const n = can.filter((r) => s.rows.some((p) => p.itemId === r.itemId)).length;
  return n === 0 ? 'none' : n === can.length ? 'all' : 'some';
}

/** True right after the header checkbox has ticked every row shown that
 *  can be ticked, while more titles could be queued than that: then
 *  "select all N matching" is offered, N the titles the queue would take
 *  (queueable). */
export function offersMatching(s: Selection, loaded: readonly ComplianceRow[], queueable: number): boolean {
  return s.mode === 'rows' && pageState(s, loaded) === 'all' && queueable > loaded.filter(pickable).length;
}

/** The names of the selection's two facts. */
export const SELECTION_FACTS = { selected: 'selected', hidden: 'hidden by filters', left: 'left the list' } as const;

/** The ticked rows the reads dropped since the selection last changed by
 *  hand, because the list no longer holds them; 0 for none. */
export function leftCount(s: Selection): number {
  return s.mode === 'rows' ? (s.left ?? 0) : 0;
}

/** The fact the selection toolbar shows for them: left the list → 3, only
 *  while above 0. */
export function leftFacts(left: number): { name: string; value: string }[] {
  return left > 0 ? [{ name: SELECTION_FACTS.left, value: fmtCount(left) }] : [];
}

/** The selection toolbar's count, attribute then value: "selected 12". */
export function selectionText(count: number): string {
  return `${SELECTION_FACTS.selected} ${fmtCount(count)}`;
}

/** The selection's two facts, each its own: selected → 12, hidden by filters
 *  → 3 (a zero is "0"). */
export function selectionFacts(count: number, hidden: number): { name: string; value: string }[] {
  return [
    { name: SELECTION_FACTS.selected, value: fmtCount(count) },
    { name: SELECTION_FACTS.hidden, value: fmtCount(hidden) },
  ];
}

/** The fact the selection toolbar shows beside its count: the ticked titles
 *  the filters hide. It is a fact about ticked rows, so with nothing ticked
 *  there is none; with rows ticked a zero is "0"; where the count can't be
 *  known (null) it is left out. */
export function hiddenFacts(count: number, hidden: number | null): { name: string; value: string }[] {
  return count > 0 && hidden !== null ? selectionFacts(count, hidden).filter((f) => f.name === SELECTION_FACTS.hidden) : [];
}

/** The rows shown that are ticked, by their ids: the data table's
 *  selection. */
export function selectedKeys(s: Selection, loaded: readonly ComplianceRow[]): Set<string> {
  return new Set(loaded.filter((r) => isSelected(s, r)).map((r) => r.itemId));
}

/** What the data table's new selection of the rows shown (next) asks of
 *  the selection, as the actions select takes: its header checkbox ticks
 *  every row shown that can be ticked, which is the header checkbox's
 *  action, and, pressed while every one is ticked, unticks them, which
 *  clears the selection as the header checkbox did; anything else (a row, a
 *  range with shift, ctrl+a over some rows) ticks or unticks row by row.
 *  With one row shown that can be ticked, the header and that row's own
 *  checkbox can't be told apart: it is the row, which keeps the ticked rows
 *  a filter hides. */
export function selectionActions(s: Selection, loaded: readonly ComplianceRow[], next: ReadonlySet<string>): SelectionAction[] {
  const now = selectedKeys(s, loaded);
  const can = loaded.filter(pickable);
  const on = can.filter((r) => next.has(r.itemId) && !now.has(r.itemId));
  const off = can.filter((r) => !next.has(r.itemId) && now.has(r.itemId));
  if (on.length === 0 && off.length === 0) return [];
  if (off.length === 0 && on.length > 1 && can.every((r) => next.has(r.itemId))) return [{ type: 'page', on: true, rows: loaded }];
  if (on.length === 0 && can.length > 1 && off.length === can.length && can.every((r) => now.has(r.itemId) && !next.has(r.itemId))) {
    return [{ type: 'page', on: false, rows: loaded }];
  }
  return [
    ...on.map((row): SelectionAction => ({ type: 'row', row, on: true, loaded })),
    ...off.map((row): SelectionAction => ({ type: 'row', row, on: false, loaded })),
  ];
}

/** What the data table of the titles is given of the selection and the
 *  order: the order it shows, the rows shown that are ticked, the rows
 *  that can be ticked (none the queue holds, none processing again can't
 *  help) and each row's name for its checkbox, "select {row}", saying so
 *  where it can't be ticked. */
export function resultsTable(
  s: Selection,
  loaded: readonly ComplianceRow[],
  o: ComplianceOrder,
): {
  sort: { columnId: ComplianceSort; direction: 'ascending' | 'descending' };
  selected: Set<string>;
  isRowSelectable: (r: ComplianceRow) => boolean;
  rowLabel: (r: ComplianceRow) => string;
} {
  return {
    sort: tableSort(o),
    selected: selectedKeys(s, loaded),
    isRowSelectable: (r) => pickable(r),
    rowLabel: (r) => rowControlNames(r).row,
  };
}

// ---- processing titles again

/** The bulk button, the confirm's title and its button: a verb, the object
 *  and the count. */
export function processLabel(titles: number): string {
  return titles === 1 ? 'process 1 title again' : `process ${fmtCount(titles)} titles again`;
}

/** The confirm's words that hang on how this installation processes
 *  titles, read live (ComplianceProcessing), in the UX session's words, in
 *  one place:
 *  - pace: how many titles the queue sends at once, ", 4 at a time"; ''
 *    while inflight isn't known;
 *  - when: the queue's window in the viewer's local time, ", between 01:00
 *    and 06:00", before the first sentence's full stop (localWindow);
 *  - keep, deleted, unknown: the body, of one title and of several, as
 *    library.originals keeps the original, deletes it once the new version
 *    is complete, or says something the console doesn't know (no word on
 *    the original then);
 *  - noEstimate: what the facts say of the titles with no estimate, and of
 *    the one title they name (now a fact, WITHOUT_ESTIMATE). */
export const PROCESS_WORDS = {
  pace: (inflight: number | null | undefined): string => (inflight != null && inflight >= 1 ? `, ${fmtCount(inflight)} at a time` : ''),
  when: (between: string): string => (between ? `, ${between}` : ''),
  keep: {
    one: (when: string) =>
      `The title is processed again from its original, with today’s settings${when}. Its current version keeps playing until the new one is ready, and the original isn’t changed.`,
    several: (pace: string, when: string) =>
      `Each title is processed again from its original, with today’s settings${pace}${when}. Its current version keeps playing until the new one is ready, and the original isn’t changed.`,
  },
  deleted: {
    one: (when: string) =>
      `The title is processed again from its original, with today’s settings${when}. Its current version keeps playing until the new one is ready. Then the original is deleted, as this server is set to do, and can’t be brought back.`,
    several: (pace: string, when: string) =>
      `Each title is processed again from its original, with today’s settings${pace}${when}. Its current version keeps playing until the new one is ready. Then the original is deleted, as this server is set to do, and can’t be brought back.`,
  },
  unknown: {
    one: (when: string) =>
      `The title is processed again from its original, with today’s settings${when}. Its current version keeps playing until the new one is ready.`,
    several: (pace: string, when: string) =>
      `Each title is processed again from its original, with today’s settings${pace}${when}. Its current version keeps playing until the new one is ready.`,
  },
};

/** The queue's window as the viewer reads it, "between 01:00 and 06:00":
 *  each end in the viewer's time (offset: minutes east of UTC, as the
 *  browser is) where the window gives its zone ("00:00Z-05:00Z",
 *  "01:00+01:00-06:00+01:00", "00:00-05:00 UTC"), as written where it gives
 *  none; '' for no window, or one the console can't read. */
export function localWindow(window: string | null | undefined, offset: number = -new Date().getTimezoneOffset()): string {
  const m = /^\s*(\d{1,2}):(\d{2})(Z|[+-]\d{2}:?\d{2})?\s*[-–]\s*(\d{1,2}):(\d{2})(Z|[+-]\d{2}:?\d{2})?\s*(UTC|Z)?\s*$/i.exec(window ?? '');
  if (!m) return '';
  const zoneOf = (z: string | undefined): number | null => {
    if (!z) return m[7] ? 0 : null;
    if (/^z$/i.test(z)) return 0;
    const [, sign, h, mm] = /^([+-])(\d{2}):?(\d{2})$/.exec(z)!;
    return (sign === '-' ? -1 : 1) * (Number(h) * 60 + Number(mm));
  };
  const end = (h: string, mm: string, z: string | undefined): string | null => {
    let minutes = Number(h) * 60 + Number(mm);
    if (Number(h) > 23 || Number(mm) > 59) return null;
    const zone = zoneOf(z);
    if (zone != null) minutes = (((minutes - zone + offset) % 1440) + 1440) % 1440;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  };
  const from = end(m[1], m[2], m[3]);
  const to = end(m[4], m[5], m[6]);
  return from && to ? `between ${from} and ${to}` : '';
}

/** library.originals, as the confirm reads it: kept, deleted once the new
 *  version is complete, or a value the console doesn't know. */
export function originalsAre(p: Pick<ComplianceProcessing, 'originals'> | null | undefined): 'keep' | 'deleted' | 'unknown' {
  const v = p?.originals?.trim().toLowerCase();
  return v === 'keep' ? 'keep' : v === 'delete-after-package' ? 'deleted' : 'unknown';
}

/** What the confirm says processing titles again does, of one title and of
 *  several, with the queue's pace and window and what becomes of the
 *  original, as this installation is set. */
export function confirmBody(titles: number, p?: ComplianceProcessing | null, offset?: number): string {
  const words = PROCESS_WORDS[originalsAre(p)];
  const when = PROCESS_WORDS.when(localWindow(p?.window, offset));
  return titles === 1 ? words.one(when) : words.several(PROCESS_WORDS.pace(p?.inflight), when);
}

/** True when processing titles again deletes their originals once their new
 *  versions are complete: the confirm's button is the danger one then. */
export function deletesOriginals(p: ComplianceProcessing | null | undefined): boolean {
  return originalsAre(p) === 'deleted';
}

/** What a confirm asks about: how many titles, the one's name, their
 *  packages' size now and estimated after, where known, and how many of them
 *  have no estimate. */
export interface ProcessScope {
  titles: number;
  name: string | null;
  packageBytes: number | null;
  estimatedBytes: number | null;
  withoutEstimate: number;
}

/** The scope of processing these rows again: their packages now and
 *  estimated after over the same titles, those with an estimate, as the
 *  report's totals are, and how many have none; one title's package now
 *  all the same. */
export function rowsScope(rows: readonly ComplianceRow[]): ProcessScope {
  const estimated = rows.filter((r) => r.estimatedBytes != null && r.estimatedBytes > 0);
  const now = rows.length === 1 ? rows : estimated;
  return {
    titles: rows.length,
    name: rows.length === 1 ? rowTitle(rows[0]) : null,
    packageBytes: now.reduce((sum, r) => sum + (r.packageBytes ?? 0), 0),
    estimatedBytes: estimated.length ? estimated.reduce((sum, r) => sum + (r.estimatedBytes ?? 0), 0) : null,
    withoutEstimate: rows.length - estimated.length,
  };
}

/** The scope of processing every title that matches again, from the report's
 *  totals over all of them that the queue would take (queueable). */
export function matchingScope(m: ComplianceTotals): ProcessScope {
  return {
    titles: m.titles,
    name: null,
    packageBytes: m.packageBytes,
    estimatedBytes: m.estimatedBytes,
    withoutEstimate: m.withoutEstimate ?? 0,
  };
}

/** A package's size now and estimated after, in words: "5.9 TB now, about
 *  1.3 TB after", "59 GB now", "about 12 GB after"; '' with neither. */
/** The confirm's facts under its sentence, one to a line: the title, when it
 *  is one; the packages now and, about, after; and how many of the titles
 *  have no estimate ("without estimate" → 64, "1" for the one title that has
 *  none). A size that is not known is no line. */
export function confirmFacts(s: ProcessScope): { label: string; value: string }[] {
  const facts: { label: string; value: string }[] = [];
  const what = s.titles === 1 ? 'package' : 'packages';
  if (s.name) facts.push({ label: 'title', value: s.name });
  if (s.packageBytes != null && s.packageBytes > 0) facts.push({ label: `${what} now`, value: fmtBytes(s.packageBytes) });
  if (s.estimatedBytes != null && s.estimatedBytes > 0) facts.push({ label: `${what} after`, value: `≈${NBSP}${fmtBytes(s.estimatedBytes)}` });
  if (s.withoutEstimate > 0) facts.push({ label: WITHOUT_ESTIMATE, value: fmtCount(s.withoutEstimate) });
  return facts;
}

/** True when a request for every match queued nothing, and katalog-manager
 *  says why (the matches changed since the confirm, or none fits): the
 *  toolbar offers every match again, as it is now. */
export function refusedMatching(r: Pick<ComplianceQueued, 'queued' | 'alreadyQueued' | 'skipped' | 'notQueuedText'>): boolean {
  return r.queued === 0 && r.alreadyQueued === 0 && r.skipped === 0 && !!r.notQueuedText?.trim();
}

/** A text of katalog-manager's, or null for none. */
function said(text: string | null | undefined): string | null {
  return text?.trim() || null;
}

const titleCount = (n: number) => `${fmtCount(n)} ${n === 1 ? 'title' : 'titles'}`;

/** The toasts after titles were queued, in katalog-manager's words: how many
 *  were queued to be processed again, then, in a plain one, how many the
 *  queue held already; none for a count it says nothing of. A server that
 *  counts titles without saying them gets the same words from the counts.
 *  Titles it didn't take are a banner (notQueuedBanner). */
export function queuedToasts(r: ComplianceQueued): { state: 'success' | 'neutral'; text: string }[] {
  const toasts: { state: 'success' | 'neutral'; text: string }[] = [];
  const queued = said(r.queuedText) ?? (r.queued > 0 ? `${titleCount(r.queued)} queued to be processed again` : null);
  if (queued) toasts.push({ state: 'success', text: queued });
  const already = said(r.alreadyText) ?? (r.alreadyQueued > 0 ? `${titleCount(r.alreadyQueued)} already in the queue` : null);
  if (already) toasts.push({ state: 'neutral', text: already });
  return toasts;
}

/** The toasts of queuedToasts, each shown with its state (show is the
 *  design system's toast). */
export function showQueued(r: ComplianceQueued, show: (text: string, o: { state: 'success' | 'neutral' }) => unknown): void {
  for (const t of queuedToasts(r)) show(t.text, { state: t.state });
}

/** The warning banner for the titles the queue didn't take, or for nothing
 *  queued at all: the console's words, "couldn’t queue 2 titles" (or "the
 *  titles" where it counts none), and under details katalog-manager's own
 *  words ("Nothing was queued: no title was selected."), then each title it
 *  didn't take and why; null when it says nothing of the kind. */
export function notQueuedBanner(
  r: Pick<ComplianceQueued, 'skipped' | 'skippedTitles' | 'message' | 'notQueuedText'>,
): { text: string; detail: string } | null {
  const skips = r.skippedTitles ?? [];
  const n = Math.max(r.skipped, skips.length);
  const why = (reason: string) => reason.trim().replace(/\.$/, '');
  const list = skips.length ? skips.map((x) => `${x.title}: ${why(x.reason)}`).join('\n') : n ? r.message.trim() : '';
  // the server's own words are only ever under details, first; the banner's
  // words are the console's: what could not be done, to how many
  const words = said(r.notQueuedText);
  if (!words && n === 0) return null;
  const what = n === 1 ? 'the title' : n > 1 ? `${fmtCount(n)} titles` : 'the titles';
  return { text: couldnt('queue', what), detail: [words, list].filter(Boolean).join('\n') };
}

/** What the queue dialog says where the answer queued nothing and held
 *  nothing already (every title skipped, or none asked for): the banner's
 *  words, "couldn’t queue the title", and under details katalog-manager's
 *  reason, with each title it didn't take. null where something was queued or
 *  was in the queue already (that is a toast, and a banner of the page for
 *  the rest), and where every match was refused because the matches changed
 *  (the toolbar offers them again: refusedMatching). */
export function queueFailure(
  r: Pick<ComplianceQueued, 'queued' | 'alreadyQueued' | 'skipped' | 'skippedTitles' | 'message' | 'notQueuedText'>,
  titles: number,
  matching: boolean,
): { text: string; details: string | null } | null {
  if (r.queued > 0 || r.alreadyQueued > 0) return null;
  if (matching && refusedMatching(r)) return null;
  const details = notQueuedBanner(r)?.detail || r.message.trim();
  return { text: couldnt('queue', titles === 1 ? 'the title' : 'the titles'), details: details || null };
}

/** The page's banner where the queue refused every match because the matching
 *  titles changed since the confirm: "couldn’t queue the titles", the cause
 *  "titles changed" and, under details, katalog-manager's own words. The
 *  toolbar offers the matches again. */
export function refusedBanner(
  r: Pick<ComplianceQueued, 'skipped' | 'skippedTitles' | 'message' | 'notQueuedText'>,
): { text: string; facts: { name: string; value: string }[] } {
  const details = notQueuedBanner(r)?.detail || r.message.trim();
  return {
    text: couldnt('queue', 'the titles'),
    facts: [
      { name: FAILURE_FACTS.cause, value: REASONS.changed },
      ...(details ? [{ name: FAILURE_FACTS.details, value: details }] : []),
    ],
  };
}

// ---- sizes

const MB = 1e6;
const GB = 1e9;
const TB = 1e12;
const NBSP = ' ';

function tenths(v: number, unit: string): string {
  const t = Math.round(v * 10);
  return `${t % 10 === 0 ? String(t / 10) : (t / 10).toFixed(1)}${NBSP}${unit}`;
}

/** A size as chino's downloads write sizes: decimal units, as storage counts
 *  them; GB with one decimal and no trailing zero ("1.4 GB", "18 GB"), MB
 *  below 1 GB ("724 MB", never "0 MB" for something there is), and TB, the
 *  same way, from 1,000 GB; the unit never on a line of its own. '—' for
 *  none. */
export function fmtBytes(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n < 0) return '—';
  const mb = Math.round(n / MB);
  if (mb < 1000) return `${n > 0 ? Math.max(1, mb) : 0}${NBSP}MB`;
  // 999.96 GB rounds to a TB: "1 TB", not "1000 GB"
  if (Math.round((n / GB) * 10) < 10000) return tenths(n / GB, 'GB');
  return tenths(n / TB, 'TB');
}

/** A size of the list: '—' for none or nothing. */
export function sizeText(n: number | null | undefined): string {
  return n != null && n > 0 ? fmtBytes(n) : '—';
}

// ---- the order, the CSV and the check

/** Each order the table sorts in, and the way it goes at first: the biggest
 *  first, titles from A. */
export const SORT_FIRST: Record<ComplianceSort, 'descending' | 'ascending'> = {
  PACKAGE_SIZE: 'descending',
  ORIGINAL_SIZE: 'descending',
  SAVING: 'descending',
  VIDEO_BITRATE: 'descending',
  TITLE: 'ascending',
};

export interface ComplianceOrder {
  sort: ComplianceSort;
  descending: boolean;
}

/** The order the table opens in: the biggest package first. */
export const DEFAULT_ORDER: ComplianceOrder = { sort: 'PACKAGE_SIZE', descending: true };

/** The order after a column's header is pressed: that column, the way it
 *  goes at first; pressed again, the other way. */
export function nextOrder(o: ComplianceOrder, sort: ComplianceSort): ComplianceOrder {
  if (o.sort === sort) return { sort, descending: !o.descending };
  return { sort, descending: SORT_FIRST[sort] === 'descending' };
}

/** The order as the data table shows it: the column, by the order's name,
 *  and the way it goes. */
export function tableSort(o: ComplianceOrder): { columnId: ComplianceSort; direction: 'ascending' | 'descending' } {
  return { columnId: o.sort, direction: o.descending ? 'descending' : 'ascending' };
}

/** The order the data table asks for once a header is pressed: it turns a
 *  column the way SORT_FIRST says at first, and the other way when pressed
 *  again, as nextOrder does; a column that is no order keeps the order. */
export function orderOf(s: { columnId: string; direction: 'ascending' | 'descending' }, o: ComplianceOrder): ComplianceOrder {
  if (!(s.columnId in SORT_FIRST)) return o;
  return { sort: s.columnId as ComplianceSort, descending: s.direction === 'descending' };
}

/** The columns of the table of titles, without their cells: the title
 *  names the row; a column the server sorts by (SORT_FIRST) keeps the order
 *  the rows came in and turns the way SORT_FIRST says at first; on a narrow
 *  table the measures move under the title first, the sizes, the status
 *  and the action second, and the title and the package stay. */
export interface ResultColumn {
  id: string;
  header: string;
  popinLabel?: string;
  align?: 'right';
  importance?: 'medium' | 'low';
  rowHeader?: true;
  compare?: (a: ComplianceRow, b: ComplianceRow) => number;
  firstSortDirection?: 'ascending' | 'descending';
}

// the rows' order is the server's: a column that sorts keeps it
const keepOrder = () => 0;

function column(id: string, header: string, more: Omit<ResultColumn, 'id' | 'header'> = {}): ResultColumn {
  const sort = id in SORT_FIRST ? { compare: keepOrder, firstSortDirection: SORT_FIRST[id as ComplianceSort] } : {};
  return { id, header, ...more, ...sort };
}

export const RESULT_COLUMNS: readonly ResultColumn[] = [
  column('TITLE', 'title', { rowHeader: true }),
  column('resolution', 'resolution', { align: 'right', importance: 'low' }),
  column('codec', 'codec', { importance: 'low' }),
  column('VIDEO_BITRATE', 'bit rate', { align: 'right', importance: 'low' }),
  column('cap', 'cap', { align: 'right', importance: 'low' }),
  column('ORIGINAL_SIZE', 'original', { align: 'right', importance: 'medium' }),
  column('PACKAGE_SIZE', 'package', { align: 'right' }),
  column('after', ESTIMATE.after, { popinLabel: ESTIMATE.after, align: 'right', importance: 'medium' }),
  column('SAVING', ESTIMATE.saving, { popinLabel: ESTIMATE.saving, align: 'right', importance: 'medium' }),
  column('audio', 'audio', { importance: 'low' }),
  column('rules', 'rules', { importance: 'low' }),
  column('outcome', 'outcome', { importance: 'medium' }),
  column('status', 'status', { importance: 'medium' }),
  column('action', '', { popinLabel: '', align: 'right', importance: 'medium' }),
];


/** The query of katalog-manager's CSV of the report: the filter and the
 *  order the table shows, the rules by comma. */
export function csvQuery(f: ComplianceFilter, o: ComplianceOrder): string {
  const v = filterVariables(f);
  const q = new URLSearchParams();
  if (v.kind) q.set('kind', v.kind);
  if (v.rules) q.set('rules', v.rules.join(','));
  if (v.search) q.set('search', v.search);
  q.set('sort', o.sort);
  q.set('descending', String(o.descending));
  return q.toString();
}

/** Where katalog-manager serves the report as a CSV, every row the filter
 *  matches in the table's order: beside its GraphQL endpoint (base, the
 *  endpoint without its /query), with the same auth. */
export function csvUrl(base: string, f: ComplianceFilter, o: ComplianceOrder): string {
  return `${base.replace(/\/+$/, '')}/compliance.csv?${csvQuery(f, o)}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The CSV's file name, as katalog-manager names it, for a response that
 *  doesn't: the kind and when the check ran, in UTC,
 *  "rules-movies-2026-10-26T1343Z.csv"; the time of the download when the
 *  check's is not known. */
export function csvFileName(kind: ComplianceKind | '', checkedAt: string | null, now: Date = new Date()): string {
  const what = KIND_OPTIONS.find((k) => k.value === kind)?.label ?? 'all';
  const at = checkedAt && !Number.isNaN(Date.parse(checkedAt)) ? new Date(checkedAt) : now;
  const stamp = `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}T${pad(at.getUTCHours())}${pad(at.getUTCMinutes())}Z`;
  return `rules-${what}-${stamp}.csv`;
}

/** The file name a response's Content-Disposition gives: filename*
 *  (percent-encoded) first, then filename, quoted or not; only a name,
 *  never a path. Null for none. */
export function dispositionName(header: string | null | undefined): string | null {
  if (!header) return null;
  const star = /filename\*\s*=\s*[^']*'[^']*'([^;]+)/i.exec(header);
  if (star) {
    try {
      const name = decodeURIComponent(star[1].trim());
      if (name) return name.split(/[\\/]/).pop() || null;
    } catch {
      /* a broken encoding: the plain name, if there is one */
    }
  }
  const plain = /filename\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;]+))/i.exec(header);
  const name = plain ? (plain[1] ?? plain[2]).replace(/\\(.)/g, '$1').trim() : '';
  return name ? name.split(/[\\/]/).pop() || null : null;
}

/** A fact: its name, then its value. */
export interface Fact {
  name: string;
  value: string;
  /** Set where the value is a status term: the state its mark shows. */
  state?: State;
}

/** The check, as three facts under the heading, each a name and its value:
 *  "last check", the time it ran; "titles checked", how many it looked at;
 *  "break a rule", how many of them do. A dash where a value isn't known,
 *  "0" for none. */
export function checkFacts(
  evaluatedAt: string | null | undefined,
  checked: number | null | undefined,
  breaking: number | null | undefined,
): Fact[] {
  const count = (n: number | null | undefined) => (n == null ? '—' : fmtCount(n));
  return [
    { name: 'last check', value: fmtTime(evaluatedAt) },
    { name: 'titles checked', value: count(checked) },
    { name: 'break a rule', value: count(breaking) },
  ];
}

/** The check's facts for the screen, running or not. While a check runs, the
 *  facts of the last one stay where the server still sends their values (a
 *  fact whose value isn't known is left out), after "check" → "running", a
 *  status. Where no value was ever read (a first check), only that one. */
export function checkFactsNow(
  evaluating: boolean,
  evaluatedAt: string | null | undefined,
  checked: number | null | undefined,
  breaking: number | null | undefined,
): Fact[] {
  const facts = checkFacts(evaluatedAt, checked, breaking);
  if (!evaluating) return facts;
  const read = !!evaluatedAt || (checked ?? 0) > 0;
  return [
    { name: CHECK_RUNNING.name, value: CHECK_RUNNING.value, state: statusState('running') },
    ...(read ? facts.filter((f) => f.value !== '—') : []),
  ];
}

/** The warning banner for the rules the server does not judge: one fact of the
 *  console's own, the count of its lines, and the server's lines, in its
 *  order and unchanged, for the banner's details. Nothing where it sends none. */
export function notJudgedBanner(lines: readonly string[]): { fact: Fact; details: string[] } | null {
  if (!lines.length) return null;
  return { fact: { name: NOT_JUDGED, value: fmtCount(lines.length) }, details: [...lines] };
}

// ---- the report's states

// True when katalog-manager does not know the report (an older one): the
// classifier of outcome.ts has it, the one place that decides "server too old".
export { notCheckedHere };

/** Why the list couldn't load, as the couldn't-load state says it: its title,
 *  the reason only (nothing the button says), whether trying again can help,
 *  and the technical detail for under "details". The cause is reasonOf's, the
 *  one classifier of every read and action; a server too old to know the
 *  report cannot be tried again. */
export function loadFailure(e: unknown): { title: string; reason: string; retry: boolean; detail: string } {
  const why = reasonOf(e);
  if (!why.allowed) return { title: 'you don’t have access to this', reason: '', retry: false, detail: why.details };
  return { title: 'couldn’t load the rules', reason: why.reason, retry: why.reason !== REASONS.tooOld, detail: why.details };
}

/** What stands under the banner while the list on the screen couldn't be
 *  read again, names and values: when the list shown was loaded (a date, as
 *  every date; none where it isn't known), the cause as a term and the
 *  server's own words. */
export function staleFacts(loadedAt: number | null, e: unknown): { name: string; value: string }[] {
  const why = loadFailure(e);
  return [
    ...(loadedAt ? [{ name: FAILURE_FACTS.loaded, value: fmtTime(new Date(loadedAt).toISOString()) }] : []),
    { name: FAILURE_FACTS.cause, value: why.reason || REASONS.notAllowed },
    ...(why.detail.trim() ? [{ name: FAILURE_FACTS.details, value: why.detail }] : []),
  ];
}

/** True once the check has looked at a title. The report's evaluatedAt is
 *  of the filter's kind and search alone, none when a search matches no
 *  title, so the unfiltered read's count (checkedTitles, of every title)
 *  says; until that read is in, a search typed means it has, as a search is
 *  typed only into the filters of a list the check has looked at. */
export function everChecked(
  r: Pick<ComplianceReport, 'evaluatedAt'>,
  checkedTitles: number | null | undefined,
  f: Pick<ComplianceFilter, 'search'>,
): boolean {
  if (r.evaluatedAt) return true;
  return checkedTitles != null ? checkedTitles > 0 : !!f.search.trim();
}

/** Where the check stands: a check running, checked (of the report's titles,
 *  or of others, ever: everChecked), or never checked. */
export function checkState(r: Pick<ComplianceReport, 'evaluating' | 'evaluatedAt'>, ever = !!r.evaluatedAt): 'checking' | 'checked' | 'never' {
  return r.evaluating ? 'checking' : ever ? 'checked' : 'never';
}

/** What takes the table's place when no title is listed, by what is true:
 *  never checked (ever: no title, everChecked; and no check running), no
 *  match for the search and the rules picked, or for the filter at all
 *  (checked titles, none of its kind and search), or nothing breaking the
 *  rules (those checked, when some aren't); null while the first check runs,
 *  which the facts line says. */
export function emptyState(
  r: Pick<ComplianceReport, 'evaluating' | 'evaluatedAt' | 'notEvaluated'>,
  f: ComplianceFilter,
  ever = !!r.evaluatedAt,
): { kind: 'unknown' | 'nomatch' | 'done'; title: string; text: string | null } | null {
  if (!ever) {
    return r.evaluating ? null : { kind: 'unknown', title: 'not checked', text: null };
  }
  if (!r.evaluatedAt || f.search.trim() || f.rules.length) {
    return { kind: 'nomatch', title: 'no matches', text: null };
  }
  const every = f.kind === 'MOVIE' ? 'Every movie' : f.kind === 'EPISODE' ? 'Every episode' : 'Every title';
  return {
    kind: 'done',
    title: 'nothing breaks the rules',
    text: r.notEvaluated.length ? `${every} follows the rules that were checked.` : `${every} follows the rules.`,
  };
}

/** How often the tab reads the report again by itself, in ms: often while a
 *  check runs, slowly while the queue holds titles, else never (0). */
export function pollMs(
  r: Pick<ComplianceReport, 'evaluating' | 'queue'> | null,
  rows: readonly Pick<ComplianceRow, 'queue'>[],
): number {
  if (!r) return 0;
  if (r.evaluating) return 5_000;
  return r.queue.queued + r.queue.processing > 0 || rows.some((x) => inQueue(x.queue)) ? 30_000 : 0;
}

/** A worker's name as the rules panel heads it: the word for it, with the
 *  name it reported when that is another. */
export function workerName(slot: string, w: Pick<WorkerRules, 'worker'>): string {
  const name = w.worker.trim();
  return name && name !== slot ? `${slot} (${name})` : slot;
}
