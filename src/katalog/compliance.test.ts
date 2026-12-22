import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fmtTime } from './status.ts';
import { reasonOf } from './outcome.ts';
import { CHECK_RUNNING, EPISODE_STATES } from './words.ts';
import {
  CLEARED_FILTER,
  NO_READ,
  TITLES_ID,
  readFailed,
  readLanded,
  wholeList,
  DEFAULT_FILTER,
  DEFAULT_ORDER,
  KIND_OPTIONS,
  NO_SELECTION,
  RULE_ORDER,
  SORT_FIRST,
  appendRows,
  bitrateText,
  blockedReason,
  canProcess,
  checkFacts,
  checkFactsNow,
  notJudgedBanner,
  checkState,
  checkedRules,
  checkedSummary,
  confirmBody,
  confirmFacts,
  countText,
  csvFileName,
  csvQuery,
  csvUrl,
  dispositionName,
  emptyState,
  everChecked,
  filterJudges,
  filterKey,
  filterVariables,
  findingText,
  fmtBitrate,
  fmtBytes,
  hiddenCount,
  leavesOut,
  inQueue,
  inRuleOrder,
  isBlocked,
  isFiltering,
  isOnlyRule,
  isSelected,
  keepChecked,
  leftCount,
  leftFacts,
  loadFailure,
  matchingScope,
  nextOrder,
  notCheckedHere,
  notQueuedBanner,
  offersMatching,
  orderOf,
  outcomeTag,
  pageState,
  pickRule,
  pollMs,
  processLabel,
  queueFacts,
  queuedToasts,
  RESULT_COLUMNS,
  resultsTable,
  rowControlNames,
  rowDetails,
  rowName,
  rowPlace,
  queueReason,
  rowStatus,
  rowTitle,
  rowsScope,
  ruleTag,
  savingBytes,
  select,
  selectedCount,
  selectedKeys,
  selectionActions,
  selectionFacts,
  hiddenFacts,
  selectionText,
  showQueued,
  signedSizeText,
  ESTIMATE,
  localWindow,
  refusedMatching,
  deletesOriginals,
  originalsAre,
  PROCESS_WORDS,
  sizeText,
  queueFailure,
  refusedBanner,
  staleFacts,
  scopeFacts,
  summaryNote,
  tableSort,
  summaryWithoutEstimate,
  titlesOf,
  workerName,
  type ComplianceFinding,
  type ComplianceRow,
  type ComplianceFilter,
  type ComplianceRule,
  type ComplianceSummary,
  type ComplianceOrder,
  type ComplianceSort,
  type Selection,
} from './compliance.ts';

const GB = 1e9;
const NB = ' ';

const row = (r: Partial<ComplianceRow>): ComplianceRow => ({
  itemId: 'm1',
  title: 'Vellmar Station',
  year: 2019,
  kind: 'MOVIE',
  seriesId: null,
  seriesTitle: null,
  season: null,
  episode: null,
  findings: [],
  originalBytes: 64 * GB,
  packageBytes: 59 * GB,
  estimatedBytes: 12 * GB,
  queue: null,
  queueReason: null,
  queueDetail: null,
  reworkBlocked: null,
  resolution: '3840×2160',
  videoCodec: 'HEVC',
  videoBitrate: 58e6,
  videoBitrateEstimated: false,
  bitrateCap: 14e6,
  packageAudio: '5.1 E-AC-3 + 2.0 AAC',
  originalAudio: '7.1 TrueHD',
  outcome: null,
  evaluatedAt: '2026-10-26T08:00:00Z',
  ...r,
});
const breaking = (...rules: ComplianceFinding['rule'][]) => rules.map((rule) => ({ rule, text: 'x', measured: null, limit: null, detail: null }));

test('the titles of a kind are counted in their own words', () => {
  assert.equal(titlesOf('MOVIE', 230), '230 movies');
  assert.equal(titlesOf('MOVIE', 1), '1 movie');
  assert.equal(titlesOf('EPISODE', 2), '2 episodes');
  assert.equal(titlesOf('', 1), '1 title');
  assert.equal(titlesOf('', 2409), '2,409 titles');
});

test('every rule has one short tag in the monospace voice, the same everywhere, in the tab’s order', () => {
  assert.deepEqual(RULE_ORDER.map(ruleTag), [
    'not packaged',
    'packaging failed',
    'bit rate > cap',
    'size > cap',
    'not HEVC',
    'no surround',
    'image subs missing',
  ]);
  assert.equal(ruleTag('AUDIO_TOO_LOUD'), 'audio too loud');
  assert.deepEqual(inRuleOrder(['NO_SURROUND', 'ZZ_NEW', 'NOT_PACKAGED', 'AA_NEW', 'OVER_SIZE_CAP']), [
    'NOT_PACKAGED',
    'OVER_SIZE_CAP',
    'NO_SURROUND',
    'AA_NEW',
    'ZZ_NEW',
  ]);
});

test('the filter asks for movies by default; "clear all" asks for every kind, rule and title', () => {
  assert.deepEqual(filterVariables(DEFAULT_FILTER), { kind: 'MOVIE', rules: null, search: null });
  assert.deepEqual(filterVariables({ kind: '', rules: ['NO_SURROUND', 'OVER_SIZE_CAP'], search: '  pine ' }), {
    kind: null,
    rules: ['OVER_SIZE_CAP', 'NO_SURROUND'],
    search: 'pine',
  });
  assert.equal(
    filterKey({ kind: 'MOVIE', rules: ['NO_SURROUND', 'OVER_SIZE_CAP'], search: 'pine' }),
    filterKey({ kind: 'MOVIE', rules: ['OVER_SIZE_CAP', 'NO_SURROUND'], search: ' pine  ' }),
  );
  // movies filter: "clear all" works from the start
  assert.equal(isFiltering(DEFAULT_FILTER), true);
  assert.equal(isFiltering(CLEARED_FILTER), false);
  assert.equal(isFiltering({ ...CLEARED_FILTER, search: '  ' }), false);
  assert.equal(isFiltering({ ...CLEARED_FILTER, rules: ['NO_SURROUND'] }), true);
  // the option that filters nothing comes first
  assert.deepEqual(KIND_OPTIONS.map((o) => o.label), ['all', 'movies', 'episodes']);
});

test('the filter bar counts what is left of every title while something filters, and nothing else', () => {
  assert.equal(countText(230, 2279, true), '230 of 2,279');
  assert.equal(countText(2279, 2279, true), '2,279 of 2,279');
  assert.equal(countText(0, 12, true), '0 of 12');
  // nothing filters: the table's heading counts them
  assert.equal(countText(2279, 2279, false), '');
  // every title not known: no count to set it against
  assert.equal(countText(230, null, true), '');
});

test('the summary picks a rule alone, and the same again shows every rule', () => {
  assert.deepEqual(pickRule(['NO_SURROUND', 'OVER_SIZE_CAP'], 'OVER_SIZE_CAP'), ['OVER_SIZE_CAP']);
  assert.deepEqual(pickRule(['OVER_SIZE_CAP'], 'OVER_SIZE_CAP'), []);
  assert.equal(isOnlyRule(['OVER_SIZE_CAP'], 'OVER_SIZE_CAP'), true);
  assert.equal(isOnlyRule(['OVER_SIZE_CAP', 'NO_SURROUND'], 'OVER_SIZE_CAP'), false);
});

test('a rule the check can’t hold the titles against yet is in neither the summary nor the filter, until its worker reports', () => {
  const by = (rule: ComplianceRule, titles: number, evaluated: boolean): ComplianceSummary => ({
    rule,
    titles,
    packageBytes: titles ? 59 * GB : 0,
    estimatedBytes: titles ? 12 * GB : null,
    withoutEstimate: 0,
    evaluated,
  });
  // neither worker has reported: the packaging's rules alone, whose 0 is
  // checked and none broken
  const neither = [
    by('NOT_PACKAGED', 9, true),
    by('PACKAGING_FAILED', 0, true),
    by('OVER_BITRATE_CAP', 0, false),
    by('OVER_SIZE_CAP', 0, false),
    by('NO_SURROUND', 0, false),
    by('IMAGE_SUBTITLES_MISSING', 0, false),
    by('VIDEO_NOT_HEVC', 0, false),
  ];
  assert.deepEqual(checkedSummary(neither), [by('NOT_PACKAGED', 9, true), by('PACKAGING_FAILED', 0, true)]);
  assert.deepEqual(checkedRules(neither), ['NOT_PACKAGED', 'PACKAGING_FAILED']);
  // the packager has, the transcoder not yet: its rules come back
  const packager = neither.map((s) => (s.rule === 'NO_SURROUND' || s.rule === 'IMAGE_SUBTITLES_MISSING' ? { ...s, titles: 50, evaluated: true } : s));
  assert.deepEqual(checkedRules(packager), ['NOT_PACKAGED', 'PACKAGING_FAILED', 'NO_SURROUND', 'IMAGE_SUBTITLES_MISSING']);
  // both have: every rule with its count, in the tab's order
  const both = neither.map((s) => ({ ...s, evaluated: true }));
  assert.deepEqual(checkedSummary(both), both);
  assert.deepEqual(checkedRules(both), RULE_ORDER);
  // before the first report, and of a rule the summary doesn't name: offered
  assert.deepEqual(checkedRules(null), RULE_ORDER);
  assert.deepEqual(checkedRules([by('NOT_PACKAGED', 9, true)]), RULE_ORDER);
  // a rule ticked leaves the filter once it isn't offered; while all are,
  // the same array, so nothing is read again
  const ticked: ComplianceRule[] = ['OVER_BITRATE_CAP', 'NO_SURROUND'];
  assert.deepEqual(keepChecked(ticked, checkedRules(packager)), ['NO_SURROUND']);
  assert.deepEqual(keepChecked(ticked, checkedRules(neither)), []);
  assert.equal(keepChecked(ticked, checkedRules(both)), ticked);
});

test('a movie reads with its year, an episode with its series and place, the table’s column without the episode’s title', () => {
  assert.equal(rowTitle(row({})), 'Vellmar Station (2019)');
  assert.equal(rowTitle(row({ year: null })), 'Vellmar Station');
  assert.equal(rowTitle(row({ title: ' ', year: null })), '(untitled)');
  const episode = row({ kind: 'EPISODE', title: 'Chapter 2', seriesTitle: 'Pellam Bay', season: 1, episode: 2 });
  assert.equal(rowTitle(episode), 'Pellam Bay, S01E02, Chapter 2');
  // the names a screen reader reads (the row's checkbox, its button) have commas, never a middle dot
  const names = rowControlNames({ ...episode, reworkBlocked: null, outcome: null } as never);
  assert.equal(names.row, 'Pellam Bay, S01E02, Chapter 2');
  assert.equal(names.process, 'process again: Pellam Bay, S01E02, Chapter 2');
  assert.ok(!names.row.includes('·') && !names.process.includes('·'));
  // the series and its place are two places, not one joined name
  assert.equal(rowName(episode), 'Pellam Bay');
  assert.equal(rowPlace(episode), 'S01E02');
  assert.equal(rowName(row({})), 'Vellmar Station (2019)');
  assert.equal(rowPlace(row({})), null);
  // a movie has no place, whatever numbers a row carries
  assert.equal(rowPlace(row({ season: 1, episode: 2 })), null);
  // an episode with a place but no series: its own title, and the place
  const loose = { ...episode, seriesTitle: ' ' };
  assert.equal(rowName(loose), 'Chapter 2');
  assert.equal(rowPlace(loose), 'S01E02');
  // an episode with nothing to place it: its own title, no place
  assert.equal(rowName({ ...episode, seriesTitle: null, season: null, episode: null }), 'Chapter 2');
  assert.equal(rowPlace({ ...episode, season: null, episode: null }), null);
  for (const e of [episode, loose]) assert.ok(!rowName(e).includes('·'));
});

test('the measures in figures: bit rates in Mbit/s, an estimated one marked, the cap, the saving', () => {
  assert.equal(fmtBitrate(34.8e6), `34.8${NB}Mbit/s`);
  assert.equal(fmtBitrate(8e6), `8${NB}Mbit/s`);
  assert.equal(fmtBitrate(14.04e6), `14${NB}Mbit/s`);
  assert.equal(fmtBitrate(640e3), `640${NB}kbit/s`);
  for (const none of [null, undefined, 0, -1, NaN]) assert.equal(fmtBitrate(none), '—', String(none));
  assert.equal(bitrateText(row({ videoBitrate: 34.8e6 })), `34.8${NB}Mbit/s`);
  assert.equal(bitrateText(row({ videoBitrate: 34.8e6, videoBitrateEstimated: true })), `≈${NB}34.8${NB}Mbit/s`);
  assert.equal(bitrateText(row({ videoBitrate: null, videoBitrateEstimated: true })), '—');
  // what processing again frees, as estimated: the package less its estimate after
  assert.equal(savingBytes(row({})), 47 * GB);
  assert.equal(savingBytes(row({ estimatedBytes: null })), null);
  assert.equal(savingBytes(row({ packageBytes: null })), null);
  // a package that may grow, as katalog-manager sorts it: less than nothing, with its sign
  assert.equal(savingBytes(row({ packageBytes: 4.6 * GB, estimatedBytes: 6.144 * GB })), 4.6 * GB - 6.144 * GB);
  assert.equal(signedSizeText(4.6 * GB - 6.144 * GB), `−1.5${NB}GB`);
  assert.equal(signedSizeText(64.6 * GB), `64.6${NB}GB`);
  assert.equal(signedSizeText(0), `0${NB}MB`);
  assert.equal(signedSizeText(null), '—');
  // the estimates are marked once, in their headers, not in their cells
  assert.deepEqual(ESTIMATE, { after: `≈${NB}after`, saving: `≈${NB}saving` });
});

test('a finding in words for the row’s details: katalog-manager’s sentence, else what was measured against the limit', () => {
  const f = {
    text: 'The video runs at 58 Mbit/s, above the 14 Mbit/s the transcoder allows for a 2160p movie.',
    measured: '58 Mbit/s',
    limit: '14 Mbit/s',
  };
  assert.equal(findingText(f), 'The video runs at 58 Mbit/s, above the 14 Mbit/s the transcoder allows for a 2160p movie.');
  assert.equal(findingText({ ...f, text: '  ' }), '58 Mbit/s, limit 14 Mbit/s');
  assert.equal(findingText({ text: '', measured: null, limit: null }), '');
});

test('a row’s details: each finding’s words and technical part by its tag, why it is blocked, the queue’s part, the original’s audio', () => {
  const h264 = { rule: 'VIDEO_NOT_HEVC' as const, text: 'The video is H.264, and the transcoder makes every video HEVC.', measured: 'H.264', limit: 'HEVC', detail: ' avc1.640028 ' };
  const size = { rule: 'OVER_SIZE_CAP' as const, text: 'The original is larger than the 16.1 GB the transcoder allows for a movie.', measured: null, limit: '16.1 GB', detail: null };
  assert.deepEqual(rowDetails(row({ findings: [h264, size], queue: 'failed', queueDetail: 'ffmpeg exited 1' })), [
    { label: 'size > cap', text: 'The original is larger than the 16.1 GB the transcoder allows for a movie.', detail: null },
    { label: 'not HEVC', text: 'The video is H.264, and the transcoder makes every video HEVC.', detail: 'avc1.640028' },
    { label: 'status detail', text: '', detail: 'ffmpeg exited 1' },
    { label: 'original audio', text: '7.1 TrueHD', detail: null },
  ]);
  // the queue's reason, the server's sentence, is under the status line's details; the status is a term
  assert.deepEqual(rowDetails(row({ findings: [], queue: 'queued', queueReason: 'It is waiting for the transcoder.', originalAudio: null })), [
    { label: 'status', text: 'queued', detail: 'It is waiting for the transcoder.' },
  ]);
  // processing again can't help: why, by "blocked", the first line
  assert.deepEqual(rowDetails(row({ findings: breaking('PACKAGING_FAILED'), reworkBlocked: 'its file is a disc image', originalAudio: null })), [
    { label: 'blocked', text: 'its file is a disc image', detail: null },
    { label: 'packaging failed', text: 'x', detail: null },
  ]);
  // blocked with no reason told: no line (the status column says it), never a label with no value
  const unsaid = rowDetails(row({ findings: breaking('PACKAGING_FAILED'), outcome: 'BLOCKED', originalAudio: null }));
  assert.deepEqual(unsaid.map((l) => l.label), ['packaging failed']);
  assert.deepEqual(rowDetails(row({ findings: [], outcome: 'BLOCKED', originalAudio: null })), []);
  // with a reason, it is the first line, once
  const said = rowDetails(row({ findings: breaking('PACKAGING_FAILED'), reworkBlocked: 'its file is a disc image', originalAudio: null }));
  assert.equal(said.filter((l) => l.label === 'blocked').length, 1);
  // the queue's part explains a status the row shows; a title done shows none
  assert.deepEqual(rowDetails(row({ findings: [], queue: 'done', queueDetail: 'ffmpeg exited 1', originalAudio: ' ' })), []);
});

test('what processing again does, as a tag: katalog-manager’s outcome, "blocked" for a title it can’t help, else from the rules', () => {
  assert.equal(outcomeTag(row({ outcome: 'REENCODE' })), 're-encode');
  assert.equal(outcomeTag(row({ outcome: 'REPACKAGE' })), 'repackage');
  assert.equal(outcomeTag(row({ outcome: 'FIRST_PACKAGE' })), 'package');
  assert.equal(outcomeTag(row({ outcome: 'BLOCKED' })), 'blocked');
  // the server's reason blocks whatever its outcome says
  assert.equal(outcomeTag(row({ outcome: 'REENCODE', reworkBlocked: 'its original was deleted after packaging' })), 'blocked');
  // no outcome told: from the rules the title breaks
  assert.equal(outcomeTag(row({ findings: breaking('OVER_BITRATE_CAP') })), 're-encode');
  assert.equal(outcomeTag(row({ findings: breaking('NO_SURROUND', 'OVER_SIZE_CAP') })), 're-encode');
  assert.equal(outcomeTag(row({ findings: breaking('NO_SURROUND') })), 'repackage');
  assert.equal(outcomeTag(row({ findings: breaking('IMAGE_SUBTITLES_MISSING') })), 'repackage');
  assert.equal(outcomeTag(row({ findings: breaking('NOT_PACKAGED', 'OVER_BITRATE_CAP'), packageBytes: null })), 'package');
  assert.equal(outcomeTag(row({ findings: breaking('PACKAGING_FAILED') })), 'repackage');
  assert.equal(outcomeTag(row({ findings: breaking('PACKAGING_FAILED'), packageBytes: null })), 'package');
  assert.equal(outcomeTag(row({ findings: [{ rule: 'SOMETHING_NEW' as ComplianceFinding['rule'], text: 'x', measured: null, limit: null, detail: null }] })), '');
});

test('a title processing again can’t help: the server’s clause, with a full stop or spaces the same, or its outcome', () => {
  assert.equal(blockedReason(row({ reworkBlocked: ' its file is a disc image. ' })), 'its file is a disc image');
  assert.equal(blockedReason(row({ reworkBlocked: '  ' })), null);
  assert.equal(blockedReason(row({})), null);
  assert.equal(isBlocked(row({ reworkBlocked: 'it has no file' })), true);
  assert.equal(isBlocked(row({ outcome: 'BLOCKED' })), true);
  assert.equal(isBlocked(row({ reworkBlocked: ' ', outcome: 'REENCODE' })), false);
});

test('a title can be ticked and processed again when the queue doesn’t hold it and processing again can help', () => {
  assert.equal(canProcess(row({})), true);
  assert.equal(canProcess(row({ queue: 'done' })), true);
  assert.equal(canProcess(row({ queue: 'failed' })), true);
  assert.equal(canProcess(row({ queue: 'queued' })), false);
  assert.equal(canProcess(row({ queue: 'sent' })), false);
  assert.equal(canProcess(row({ reworkBlocked: 'its file is a disc image' })), false);
  assert.equal(canProcess(row({ queue: 'failed', reworkBlocked: 'its original was deleted after packaging' })), false);
  assert.equal(canProcess(row({ outcome: 'BLOCKED' })), false);
});

test('a row’s checkbox and button are named by what they do, and a title processing again can’t help says "blocked", once', () => {
  // the data table names the checkbox "select {row}"
  assert.deepEqual(rowControlNames(row({})), { row: 'Vellmar Station (2019)', process: 'process again: Vellmar Station (2019)' });
  // the reason is not in the name: it is the first line of the row's details
  assert.deepEqual(rowControlNames(row({ reworkBlocked: 'its video is Dolby Vision profile 7, which needs a tone-mapping encode' })), {
    row: 'Vellmar Station (2019), blocked',
    process: 'process again: Vellmar Station (2019), blocked',
  });
  // blocked with no reason told
  assert.equal(rowControlNames(row({ outcome: 'BLOCKED' })).row, 'Vellmar Station (2019), blocked');
  // the term is in each name once
  for (const n of Object.values(rowControlNames(row({ outcome: 'BLOCKED' })))) assert.equal(n.split('blocked').length - 1, 1, n);
});

test('a row’s status in the status vocabulary’s words and the design system’s state, one word and nothing else; a title done has none', () => {
  assert.deepEqual(rowStatus('queued'), { state: 'information', text: 'queued' });
  assert.deepEqual(rowStatus('sent'), { state: 'information', text: 'processing' });
  assert.deepEqual(rowStatus('failed'), { state: 'warning', text: 'needs attention' });
  assert.equal(rowStatus('done'), null);
  assert.equal(rowStatus(null), null);
});

test('the queue’s reason is katalog-manager’s sentence as it is, for a row that has a status; a failure told no reason says so', () => {
  assert.equal(queueReason('queued', 'It is waiting for the transcoder.'), 'It is waiting for the transcoder.');
  assert.equal(queueReason('sent', ' The packager is working on it. '), 'The packager is working on it.');
  assert.equal(queueReason('failed', 'The transcoder failed.'), 'The transcoder failed.');
  // told no reason: none, not a sentence of the console's own
  assert.equal(queueReason('failed', '  '), null);
  assert.equal(queueReason('failed'), null);
  assert.equal(queueReason('queued'), null);
  assert.equal(queueReason('done', 'The transcoder failed.'), null);
  assert.equal(queueReason(null, 'x'), null);
});

test('a title is in the queue while it is queued or sent', () => {
  assert.equal(inQueue('queued'), true);
  assert.equal(inQueue('sent'), true);
  for (const q of ['done', 'failed', null, undefined]) assert.equal(inQueue(q), false, String(q));
});

test('the queue is four facts, each a name and its count; a zero is "0"', () => {
  const facts = queueFacts({ queued: 6, processing: 2, processed: 1234, failed: 1 });
  assert.deepEqual(facts.map((f) => `${f.name} ${f.count}`), ['queued 6', 'processing 2', 'needs attention 1', 'processed again 1,234']);
  assert.deepEqual(facts.map((f) => f.state), ['information', 'information', 'warning', null]);
  const none = queueFacts({ queued: 0, processing: 0, processed: 0, failed: 0 });
  assert.deepEqual(none.map((f) => f.count), ['0', '0', '0', '0']);
  assert.deepEqual(none.map((f) => f.state), [null, null, null, null]);
});

test('a row’s status is two facts: the queue’s reason, and its technical part apart', () => {
  const lines = rowDetails(row({ findings: [], queue: 'failed', queueReason: 'The transcoder failed.', queueDetail: 'exit 1', originalAudio: null }));
  assert.deepEqual(lines, [
    { label: 'status', text: 'needs attention', detail: 'The transcoder failed.' },
    { label: 'status detail', text: '', detail: 'exit 1' },
  ]);
  // each status is a term of the one list the column uses: queued, processing, needs attention
  for (const [queue, term] of [['queued', 'queued'], ['sent', 'processing'], ['failed', 'needs attention']] as const) {
    assert.equal(rowDetails(row({ findings: [], queue, queueReason: 'words', originalAudio: null }))[0].text, term, queue);
  }
  // a status with no technical part is one fact; no status, none
  assert.equal(rowDetails(row({ findings: [], queue: 'queued', queueReason: 'It is waiting.', queueDetail: '  ', originalAudio: null })).length, 1);
  // a technical part with no reason is still its own fact
  assert.deepEqual(rowDetails(row({ findings: [], queue: 'queued', queueReason: null, queueDetail: 'x', originalAudio: null })), [
    { label: 'status detail', text: '', detail: 'x' },
  ]);
  assert.equal(rowDetails(row({ findings: [], queue: null, queueReason: 'x', queueDetail: 'y', originalAudio: null })).length, 0);
});

// ---- the selection

const a = row({ itemId: 'a' });
const b = row({ itemId: 'b' });
const c = row({ itemId: 'c' });
const q = row({ itemId: 'q', queue: 'queued' });
const page = [a, b, c, q];
const run = (...actions: Parameters<typeof select>[1][]): Selection => actions.reduce(select, NO_SELECTION);
const ids = (s: Selection) => (s.mode === 'rows' ? s.rows.map((r) => r.itemId) : s.mode);

test('rows are ticked one at a time; one the queue holds can’t be', () => {
  let s = run({ type: 'row', row: a, on: true, loaded: page }, { type: 'row', row: c, on: true, loaded: page });
  assert.deepEqual(ids(s), ['a', 'c']);
  assert.equal(isSelected(s, a), true);
  assert.equal(isSelected(s, b), false);
  assert.equal(selectedCount(s, 120), 2);
  assert.equal(pageState(s, page), 'some');
  s = select(s, { type: 'row', row: a, on: false, loaded: page });
  assert.deepEqual(ids(s), ['c']);
  assert.equal(select(s, { type: 'row', row: q, on: true, loaded: page }), s);
  assert.equal(isSelected(s, q), false);
});

test('the header checkbox ticks the rows on screen; only then is every match offered, and pressed again it clears', () => {
  const s = run({ type: 'page', on: true, rows: page });
  assert.deepEqual(ids(s), ['a', 'b', 'c']);
  assert.equal(pageState(s, page), 'all');
  // 248 the queue doesn't hold: more than the 3 on screen that can be ticked
  assert.equal(offersMatching(s, page, 248), true);
  // every title that could be queued is on screen and ticked: nothing more to offer
  assert.equal(offersMatching(s, page, 3), false);
  // not every row on screen ticked: not offered
  assert.equal(offersMatching(run({ type: 'row', row: a, on: true, loaded: page }), page, 248), false);
  assert.equal(offersMatching(NO_SELECTION, [], 248), false);
  assert.deepEqual(select(s, { type: 'page', on: false, rows: page }), NO_SELECTION);
});

test('the fact "hidden by filters" is a fact about ticked rows: none with nothing ticked, a zero as "0" with rows ticked', () => {
  assert.deepEqual(hiddenFacts(0, 0), []);
  assert.deepEqual(hiddenFacts(0, 5), []);
  assert.deepEqual(hiddenFacts(3, 0), [{ name: 'hidden by filters', value: '0' }]);
  assert.deepEqual(hiddenFacts(3, 1200), [{ name: 'hidden by filters', value: '1,200' }]);
  // the toolbar draws the group only when it holds a fact (an unknown hidden count and none left: none)
  assert.deepEqual([...hiddenFacts(3, null), ...leftFacts(0)], []);
  const view = readFileSync(new URL('./RulesView.tsx', import.meta.url), 'utf8');
  assert.match(view, /const sideFacts = \[\.\.\.hiddenFacts\(count, hidden\), \.\.\.leftFacts\(leftCount\(sel\)\)\];/);
  assert.match(view, /\{sideFacts\.length > 0 && <Facts className="kat__nowrap" items=\{sideFacts\} aria-label="selection" \/>\}/);
});

test('the fact "left the list" is the count of ticked rows the reads dropped: only while above 0', () => {
  assert.deepEqual(leftFacts(0), []);
  assert.deepEqual(leftFacts(2), [{ name: 'left the list', value: '2' }]);
  assert.deepEqual(leftFacts(1200), [{ name: 'left the list', value: '1,200' }]);
  assert.equal(leftCount(NO_SELECTION), 0);
  assert.equal(leftCount({ mode: 'matching', key: 'k' }), 0);
});

test('a ticked title the list no longer holds is dropped from the selection when the whole list is read; a filter’s or a missing page’s is kept', () => {
  const s = run({ type: 'page', on: true, rows: page });
  const rest = page.filter((r) => r.itemId !== 'b');
  const whole = { type: 'loaded' as const, rows: rest, filter: DEFAULT_FILTER, complete: true };
  // b is gone from a whole list no filter shrank: dropped, counted, not selected, not sent
  const next = select(s, whole);
  assert.deepEqual(ids(next), ['a', 'c']);
  assert.equal(leftCount(next), 1);
  assert.equal(selectedCount(next, 120), 2);
  assert.equal(hiddenCount(next, rest, DEFAULT_FILTER), 0);
  // more of the list still to load: b may be further down, it stays and isn't counted
  assert.deepEqual(ids(select(s, { ...whole, complete: false })), ['a', 'b', 'c']);
  assert.equal(leftCount(select(s, { ...whole, complete: false })), 0);
  // no filter or completeness given: as before
  assert.deepEqual(ids(select(s, { type: 'loaded', rows: rest })), ['a', 'b', 'c']);
  // a filter that leaves b out hides it: it stays selected, under "hidden by filters"
  const named = { ...DEFAULT_FILTER, search: 'zzz-not-b' };
  const hiding = select(s, { ...whole, filter: { ...DEFAULT_FILTER, kind: 'EPISODE' as const }, rows: [] });
  assert.deepEqual(ids(hiding), ['a', 'b', 'c']);
  assert.equal(leftCount(hiding), 0);
  assert.equal(hiddenCount(hiding, [], { ...DEFAULT_FILTER, kind: 'EPISODE' }), 3);
  assert.deepEqual(ids(select(s, { ...whole, filter: named })), ['a', 'b', 'c']);
  // a second read that drops another title adds to the count: 3 ticked, one dropped by each of two reads
  const second = select(next, { type: 'loaded', rows: [rest[0]], filter: DEFAULT_FILTER, complete: true });
  assert.deepEqual(ids(second), ['a']);
  assert.equal(leftCount(second), 2);
  assert.equal(selectedCount(second, 120), 1);
  // a read that drops none leaves the count, any change of the selection takes it away
  const again = select(next, { type: 'loaded', rows: rest, filter: DEFAULT_FILTER, complete: true });
  assert.equal(again, next);
  assert.equal(leftCount(select(next, { type: 'loaded', rows: [row({ itemId: 'a', packageBytes: 1 }), ...rest.slice(1)], filter: DEFAULT_FILTER, complete: true })), 1);
  assert.equal(leftCount(select(next, { type: 'row', row: b, on: true, loaded: page })), 0);
  assert.equal(leftCount(select(next, { type: 'clear' })), 0);
  assert.equal(leftCount(select(next, { type: 'page', on: true, rows: page })), 0);
  // a row that comes back is not ticked again by itself
  assert.deepEqual(ids(select(next, { type: 'loaded', rows: page, filter: DEFAULT_FILTER, complete: true })), ['a', 'c']);
  // every match ticked is the server's count, not rows: nothing to drop
  const all = run({ type: 'matching', key: filterKey(DEFAULT_FILTER) });
  assert.equal(select(all, whole), all);
});

test('"process again" names only the titles still selected: a dropped title is not sent', () => {
  const s = run({ type: 'page', on: true, rows: page });
  const next = select(s, { type: 'loaded', rows: page.filter((r) => r.itemId !== 'b'), filter: DEFAULT_FILTER, complete: true });
  assert.deepEqual(next.mode === 'rows' ? next.rows.map((r) => r.itemId) : [], ['a', 'c']);
  const view = readFileSync(new URL('./RulesView.tsx', import.meta.url), 'utf8');
  assert.match(view, /items: sel\.rows\.map\(\(r\) => r\.itemId\)/);
  // the view asks wholeList (not the source's own test) and gives the filter the rows were read with
  assert.match(view, /complete: wholeList\(report, rows\)/);
  assert.match(view, /filter: readWith \?\? undefined/);
});

test('a read is the whole list only with no next page, no check running and every row held its own; a note of the server’s does not stop a drop', () => {
  const s = run({ type: 'page', on: true, rows: page });
  const rest = page.filter((r) => r.itemId !== 'b');
  const whole = { nextCursor: null, evaluating: false, notEvaluated: [] as string[], rows: rest };
  assert.equal(wholeList(whole, rest), true);
  assert.equal(wholeList({ ...whole, nextCursor: 'c2' }, rest), false);
  assert.equal(wholeList({ ...whole, evaluating: true }, rest), false);
  // the last page after others: its rows are not all that are held
  assert.equal(wholeList({ ...whole, rows: rest.slice(1) }, rest), false);
  const noted = { ...whole, notEvaluated: ['VIDEO_NOT_HEVC'] };
  assert.equal(wholeList(noted, rest), true);
  assert.equal(wholeList(null, rest), false);
  // as the selection reads it: a title the read lacks stays unless the read is whole
  const after = (r: Parameters<typeof wholeList>[0]) =>
    ids(select(s, { type: 'loaded', rows: rest, filter: DEFAULT_FILTER, complete: wholeList(r, rest) }));
  assert.deepEqual(after(whole), ['a', 'c']);
  assert.deepEqual(after({ ...whole, nextCursor: 'c2' }), ['a', 'b', 'c']);
  assert.deepEqual(after({ ...whole, evaluating: true }), ['a', 'b', 'c']);
  assert.deepEqual(after({ ...whole, rows: rest.slice(1) }), ['a', 'b', 'c']);
  assert.deepEqual(after(noted), ['a', 'c']);
});

test('a title leaves only while a rule it breaks is checked: with none checked it stays ticked', () => {
  const none = row({ itemId: 'none', findings: breaking('NO_SURROUND') });
  const one = row({ itemId: 'one', findings: breaking('NO_SURROUND', 'OVER_SIZE_CAP') });
  const bare = row({ itemId: 'bare', findings: [] });
  const s = run({ type: 'page', on: true, rows: [none, one, bare] });
  const next = select(s, { type: 'loaded', rows: [], filter: DEFAULT_FILTER, complete: true, unchecked: ['NO_SURROUND'] });
  assert.deepEqual(ids(next), ['none']);
  assert.equal(leftCount(next), 2);
});

test('left the list goes with the person’s next filter or send once nothing is ticked, and stays while titles are', () => {
  const whole = (rows: ComplianceRow[]) => ({ type: 'loaded' as const, rows, filter: DEFAULT_FILTER, complete: true });
  const two = select(run({ type: 'page', on: true, rows: [a, b] }), whole([a]));
  assert.equal(select(two, { type: 'acted' }), two);
  const none = select(two, whole([]));
  assert.equal(leftCount(none), 2);
  assert.equal(leftCount(select(none, { type: 'acted' })), 0);
  // the view's own change of the filter's key is no act of the person's
  assert.equal(select(none, { type: 'filter', key: 'other' }), none);
});

test('a read that fails keeps the rows, the report, the filter they were read with and so the selection; one that answers replaces them with their filter', () => {
  const report = { nextCursor: null, evaluating: false, notEvaluated: [], rows: page } as unknown as Parameters<typeof readLanded>[0]['report'];
  const filter = { ...DEFAULT_FILTER, search: 'Station' };
  const got = readLanded({ report, rows: page, filter, unestimated: 2, at: 7 });
  assert.deepEqual(got, { report, rows: page, filter, unestimated: 2, error: null, loadedAt: 7 });
  const boom = new Error('network');
  const failed = readFailed(got, boom);
  assert.equal(failed.error, boom);
  assert.equal(failed.rows, page);
  assert.equal(failed.report, report);
  assert.equal(failed.filter, filter);
  assert.equal(failed.loadedAt, 7);
  // the view's effect runs on the rows; a failure leaves them the same list, so the selection is untouched
  const s = run({ type: 'page', on: true, rows: page });
  assert.equal(select(s, { type: 'loaded', rows: failed.rows, filter: failed.filter ?? undefined, complete: wholeList(failed.report, failed.rows) }), s);
  // a failure before any answer holds nothing, and says so
  assert.equal(readFailed(NO_READ, boom).rows.length, 0);
  // the next answer clears the error
  assert.equal(readLanded({ report, rows: page, filter, unestimated: null, at: 9 }).error, null);
  // the view hands a failure to this, not to its own state
  const view = readFileSync(new URL('./RulesView.tsx', import.meta.url), 'utf8');
  assert.match(view, /setRead\(\(prev\) => readFailed\(prev, e\)\)/);
});

test('the skip link is the design system’s and leads to the id the titles’ box carries', () => {
  assert.equal(TITLES_ID, 'rules-titles');
  const view = readFileSync(new URL('./RulesView.tsx', import.meta.url), 'utf8');
  // the component, led by the shared id: it is drawn only while an element has that id
  assert.match(view, /<SkipLink to=\{TITLES_ID\}>\{ROW_WORDS\.skipToTitles\}<\/SkipLink>/);
  assert.match(view, /<div className="kat__scrollbox" id=\{TITLES_ID\}>/);
  // no second spelling of the target in the view
  assert.doesNotMatch(view, /rules-titles/);
  // the console keeps no link, helper or style of its own for it
  assert.doesNotMatch(view, /kat__skip|skipHref|focusFirstStop/);
  assert.doesNotMatch(readFileSync(new URL('./katalog.css', import.meta.url), 'utf8'), /kat__skip/);
  assert.doesNotMatch(readFileSync(new URL('./compliance.ts', import.meta.url), 'utf8'), /skipHref|focusFirstStop|FIRST_STOP/);
});

test('every match ticked counts all that match, the rows not loaded too', () => {
  const key = filterKey(DEFAULT_FILTER);
  const s = run({ type: 'page', on: true, rows: page }, { type: 'matching', key });
  assert.deepEqual(s, { mode: 'matching', key });
  assert.equal(selectedCount(s, 248), 248);
  assert.deepEqual(selectionFacts(selectedCount(s, 248), hiddenCount(s, page, DEFAULT_FILTER)), [
    { name: 'selected', value: '248' },
    { name: 'hidden by filters', value: '0' },
  ]);
  assert.equal(selectionText(selectedCount(s, 248)), 'selected 248');
  assert.equal(isSelected(s, row({ itemId: 'loaded later' })), true);
  assert.equal(isSelected(s, q), false);
  assert.equal(pageState(s, page), 'all');
  assert.equal(offersMatching(s, page, 248), false);
  // unticking a row leaves the other rows on screen
  assert.deepEqual(ids(select(s, { type: 'row', row: b, on: false, loaded: page })), ['a', 'c']);
});

test('a filter change keeps the ticked rows, counting those hidden; every match of another filter goes', () => {
  const rows = run({ type: 'row', row: a, on: true, loaded: page }, { type: 'row', row: b, on: true, loaded: page });
  const other = filterKey({ ...DEFAULT_FILTER, search: 'pine' });
  const kept = select(rows, { type: 'filter', key: other });
  assert.equal(kept, rows);
  // the new filter shows only b and a new row
  const shown = [b, row({ itemId: 'd' })];
  const searched = { ...DEFAULT_FILTER, search: 'pine' };
  assert.equal(hiddenCount(kept, shown, searched), 1);
  assert.deepEqual(selectionFacts(selectedCount(kept, 99), hiddenCount(kept, shown, searched)), [
    { name: 'selected', value: '2' },
    { name: 'hidden by filters', value: '1' },
  ]);
  const all = run({ type: 'matching', key: filterKey(DEFAULT_FILTER) });
  assert.deepEqual(select(all, { type: 'filter', key: other }), NO_SELECTION);
  assert.equal(select(all, { type: 'filter', key: filterKey(DEFAULT_FILTER) }), all);
});

test('rows read again: a ticked row is kept as it is now, and drops out once the queue holds it', () => {
  const s = run({ type: 'page', on: true, rows: page });
  const aNow = row({ itemId: 'a', packageBytes: 58 * GB });
  const bQueued = row({ itemId: 'b', queue: 'sent' });
  const next = select(s, { type: 'loaded', rows: [aNow, bQueued] });
  assert.deepEqual(ids(next), ['a', 'c']);
  assert.equal(next.mode === 'rows' && next.rows[0], aNow);
  // nothing new: the same selection
  assert.equal(select(next, { type: 'loaded', rows: [aNow] }), next);
  // processing it again can't help any more: it drops out too
  assert.deepEqual(ids(select(next, { type: 'loaded', rows: [row({ itemId: 'c', reworkBlocked: 'it has no file' })] })), ['a']);
});

test('every way of selecting leaves out a title processing again can’t help, and counts without it', () => {
  const disc = row({ itemId: 'x', reworkBlocked: 'its file is a disc image' });
  const shown = [a, disc, b, q];
  // one at a time: it can't be ticked
  assert.equal(select(NO_SELECTION, { type: 'row', row: disc, on: true, loaded: shown }), NO_SELECTION);
  // the header checkbox ticks the others, and shows a tick once they are all ticked
  const s = run({ type: 'page', on: true, rows: shown });
  assert.deepEqual(ids(s), ['a', 'b']);
  assert.deepEqual(selectionFacts(selectedCount(s, 250), hiddenCount(s, shown, DEFAULT_FILTER)), [
    { name: 'selected', value: '2' },
    { name: 'hidden by filters', value: '0' },
  ]);
  assert.equal(pageState(s, shown), 'all');
  assert.equal(isSelected(s, disc), false);
  // select all is offered while the queue would take more than the 2 on screen (queueable leaves it out)
  assert.equal(offersMatching(s, shown, 2), false);
  assert.equal(offersMatching(s, shown, 248), true);
  // every match ticked: it stays unticked, and the count is queueable's
  const all = select(s, { type: 'matching', key: filterKey(DEFAULT_FILTER) });
  assert.equal(isSelected(all, disc), false);
  assert.equal(selectedCount(all, 248), 248);
  // unticking a row of every match keeps the others that can be ticked, and not it
  assert.deepEqual(ids(select(all, { type: 'row', row: a, on: false, loaded: shown })), ['b']);
  // nothing on screen can be ticked: the header checkbox has nothing to tick
  assert.equal(pageState(NO_SELECTION, [disc, q]), 'none');
});

test('the data table shows the ticked rows on screen, every match as every row that can be ticked', () => {
  assert.deepEqual([...selectedKeys(NO_SELECTION, page)], []);
  assert.deepEqual([...selectedKeys(run({ type: 'row', row: c, on: true, loaded: page }), page)], ['c']);
  // a row ticked and hidden by a filter since is not on screen
  assert.deepEqual([...selectedKeys(run({ type: 'row', row: c, on: true, loaded: page }), [a, b])], []);
  const all = run({ type: 'matching', key: filterKey(DEFAULT_FILTER) });
  assert.deepEqual([...selectedKeys(all, page)], ['a', 'b', 'c']);
});

test('the data table’s checkboxes ask the selection what its own did: a row, a range, the header ticking and clearing', () => {
  const apply = (s: Selection, next: string[], shown = page) => selectionActions(s, shown, new Set(next)).reduce(select, s);
  // a row's checkbox
  let s = apply(NO_SELECTION, ['b']);
  assert.deepEqual(ids(s), ['b']);
  assert.deepEqual(selectionActions(s, page, new Set(['b'])), []);
  s = apply(s, []);
  assert.deepEqual(ids(s), []);
  // a range with shift: row by row, not the header's
  assert.deepEqual(selectionActions(NO_SELECTION, page, new Set(['a', 'b'])).map((x) => x.type), ['row', 'row']);
  assert.deepEqual(ids(apply(NO_SELECTION, ['a', 'b'])), ['a', 'b']);
  // the header: every row on screen that can be ticked, then every match is offered
  assert.deepEqual(selectionActions(run({ type: 'row', row: a, on: true, loaded: page }), page, new Set(['a', 'b', 'c'])), [
    { type: 'page', on: true, rows: page },
  ]);
  s = apply(NO_SELECTION, ['a', 'b', 'c']);
  assert.equal(pageState(s, page), 'all');
  assert.equal(offersMatching(s, page, 248), true);
  // pressed again it clears, a row a filter hides too, as the header checkbox did
  const hidden = run({ type: 'row', row: row({ itemId: 'h' }), on: true, loaded: [] }, { type: 'page', on: true, rows: page });
  assert.deepEqual(selectionActions(hidden, page, new Set()), [{ type: 'page', on: false, rows: page }]);
  assert.equal(apply(hidden, []), NO_SELECTION);
  // a row unticked of every match keeps the other rows shown
  const all = run({ type: 'matching', key: filterKey(DEFAULT_FILTER) });
  assert.deepEqual(ids(apply(all, ['a', 'c'])), ['a', 'c']);
  // a row the queue holds is never asked for
  assert.deepEqual(selectionActions(NO_SELECTION, page, new Set(['q'])), []);
});

test('unticking the last ticked row shown keeps the ticked rows a filter hides', () => {
  // three ticked, then a search leaves the first alone on screen
  const s = run(
    { type: 'row', row: a, on: true, loaded: page },
    { type: 'row', row: b, on: true, loaded: page },
    { type: 'row', row: c, on: true, loaded: page },
  );
  const shown = [a];
  const searched = { ...DEFAULT_FILTER, search: 'zzz' };
  assert.deepEqual(selectionFacts(selectedCount(s, 248), hiddenCount(s, shown, searched)), [
    { name: 'selected', value: '3' },
    { name: 'hidden by filters', value: '2' },
  ]);
  // its checkbox unticked: the data table hands over no ticked row, as its header would
  const after = select(s, { type: 'table', next: new Set(), loaded: shown });
  assert.deepEqual(ids(after), ['b', 'c']);
  assert.deepEqual(selectionFacts(selectedCount(after, 248), hiddenCount(after, shown, searched)), [
    { name: 'selected', value: '2' },
    { name: 'hidden by filters', value: '2' },
  ]);
  // the same among rows that can't be ticked
  assert.deepEqual(ids(select(s, { type: 'table', next: new Set(), loaded: [a, q, row({ itemId: 'x', outcome: 'BLOCKED' })] })), ['b', 'c']);
  // with two rows shown and ticked, the header's untick still clears
  assert.equal(select(s, { type: 'table', next: new Set(), loaded: [a, b] }), NO_SELECTION);
});

test('every change the data table asks for is applied, a range of rows at once', () => {
  assert.deepEqual(ids(select(NO_SELECTION, { type: 'table', next: new Set(['a', 'b']), loaded: page })), ['a', 'b']);
  const two = run({ type: 'row', row: a, on: true, loaded: page }, { type: 'row', row: b, on: true, loaded: page });
  // b off and c on in one change
  assert.deepEqual(ids(select(two, { type: 'table', next: new Set(['a', 'c']), loaded: page })), ['a', 'c']);
  // the header ticks every row on screen that can be ticked
  assert.deepEqual(ids(select(NO_SELECTION, { type: 'table', next: new Set(['a', 'b', 'c', 'q']), loaded: page })), ['a', 'b', 'c']);
});

test('the data table is given the order, the rows ticked, which rows can be ticked and each checkbox’s name with why not', () => {
  const blocked = row({ itemId: 'x', reworkBlocked: 'its video is Dolby Vision profile 7, which needs a tone-mapping encode' });
  const shown = [a, b, q, blocked];
  const t = resultsTable(run({ type: 'row', row: b, on: true, loaded: shown }), shown, { sort: 'TITLE', descending: false });
  assert.deepEqual(t.sort, { columnId: 'TITLE', direction: 'ascending' });
  assert.deepEqual([...t.selected], ['b']);
  assert.deepEqual(shown.map(t.isRowSelectable), [true, true, false, false]);
  assert.equal(t.isRowSelectable(row({ outcome: 'BLOCKED' })), false);
  assert.equal(t.rowLabel(a), 'Vellmar Station (2019)');
  assert.equal(t.rowLabel(blocked), 'Vellmar Station (2019), blocked');
});

test('the table’s columns: the title names the row, a column sorts on the server and keeps the order the rows came in', () => {
  assert.deepEqual(RESULT_COLUMNS.filter((c) => c.rowHeader).map((c) => c.id), ['TITLE']);
  const sorting = RESULT_COLUMNS.filter((c) => c.compare || c.firstSortDirection || 'sortValue' in c);
  assert.deepEqual(sorting.map((c) => c.id).sort(), Object.keys(SORT_FIRST).sort());
  // the rows in the server's order, the biggest first, and a press of each header
  const rows = [row({ itemId: 'small', title: 'Zeta', packageBytes: 1 }), row({ itemId: 'big', title: 'Alpha', packageBytes: 9 })];
  for (const c of sorting) {
    assert.equal('sortValue' in c, false, c.id);
    assert.equal(c.firstSortDirection, SORT_FIRST[c.id as ComplianceSort], c.id);
    // the data table sorts by compare, the way it goes too: the order stays
    for (const way of [1, -1]) assert.deepEqual([...rows].sort((x, y) => way * c.compare!(x, y)).map((r) => r.itemId), ['small', 'big'], c.id);
  }
  // on a narrow table the title, the details and the package stay
  assert.deepEqual(RESULT_COLUMNS.filter((c) => !c.importance).map((c) => c.id), ['TITLE', 'PACKAGE_SIZE']);
});

// ---- processing again

test('the bulk button, the confirm’s title and its button name the count', () => {
  assert.equal(processLabel(12), 'process 12 titles again');
  assert.equal(processLabel(1), 'process 1 title again');
  assert.equal(processLabel(2409), 'process 2,409 titles again');
});

const keep = { originals: 'keep', inflight: 4, window: null };
const deleted = { originals: 'delete-after-package', inflight: 4, window: null };

test('the confirm’s body, in the UX session’s words, as this installation processes titles', () => {
  assert.equal(
    confirmBody(12, keep),
    'Each title is processed again from its original, with today’s settings, 4 at a time. Its current version keeps playing until the new one is ready, and the original isn’t changed.',
  );
  assert.equal(
    confirmBody(1, keep),
    'The title is processed again from its original, with today’s settings. Its current version keeps playing until the new one is ready, and the original isn’t changed.',
  );
  assert.equal(
    confirmBody(12, deleted),
    'Each title is processed again from its original, with today’s settings, 4 at a time. Its current version keeps playing until the new one is ready. Then the original is deleted, as this server is set to do, and can’t be brought back.',
  );
  assert.equal(
    confirmBody(1, deleted),
    'The title is processed again from its original, with today’s settings. Its current version keeps playing until the new one is ready. Then the original is deleted, as this server is set to do, and can’t be brought back.',
  );
  assert.equal(deletesOriginals(deleted), true);
  assert.equal(deletesOriginals(keep), false);
  // the pace as the queue's inflight is, and left out while it isn't known
  assert.equal(PROCESS_WORDS.pace(1), ', 1 at a time');
  assert.equal(PROCESS_WORDS.pace(0), '');
  assert.equal(
    confirmBody(3, { ...keep, inflight: null }),
    'Each title is processed again from its original, with today’s settings. Its current version keeps playing until the new one is ready, and the original isn’t changed.',
  );
  // a setting the console doesn't know, or none: no word on the original, nor danger
  assert.equal(originalsAre({ originals: 'archive' }), 'unknown');
  assert.equal(originalsAre(null), 'unknown');
  assert.equal(
    confirmBody(2, null),
    'Each title is processed again from its original, with today’s settings. Its current version keeps playing until the new one is ready.',
  );
  assert.equal(deletesOriginals(null), false);
});

test('the queue’s window, in the viewer’s time, before the first sentence’s full stop, of one title too', () => {
  const cet = 60; // minutes east of UTC
  assert.equal(
    confirmBody(12, { ...keep, window: '00:00Z-05:00Z' }, cet),
    'Each title is processed again from its original, with today’s settings, 4 at a time, between 01:00 and 06:00. Its current version keeps playing until the new one is ready, and the original isn’t changed.',
  );
  assert.equal(
    confirmBody(1, { ...deleted, window: '00:00Z-05:00Z' }, cet),
    'The title is processed again from its original, with today’s settings, between 01:00 and 06:00. Its current version keeps playing until the new one is ready. Then the original is deleted, as this server is set to do, and can’t be brought back.',
  );
  // its zone given each way, and across midnight
  assert.equal(localWindow('23:00+01:00-07:00+01:00', -300), 'between 17:00 and 01:00');
  assert.equal(localWindow('22:00-06:00 UTC', cet), 'between 23:00 and 07:00');
  assert.equal(localWindow('22:00Z – 06:00Z', 0), 'between 22:00 and 06:00');
  // no zone: as it is written
  assert.equal(localWindow('23:00-07:00', -300), 'between 23:00 and 07:00');
  assert.equal(localWindow('1:00-6:00', cet), 'between 01:00 and 06:00');
  // none, or one the console can't read
  for (const w of [null, '', 'nights', '25:00-07:00']) assert.equal(localWindow(w, cet), '', String(w));
});

test('the confirm’s facts, in the UX session’s words: the packages now and about after, and those with no estimate', () => {
  assert.deepEqual(confirmFacts(rowsScope([row({ packageBytes: 78.8 * GB, estimatedBytes: 11.9 * GB })])), [
    { label: 'title', value: 'Vellmar Station (2019)' },
    { label: 'package now', value: `78.8${NB}GB` },
    { label: 'package after', value: `≈${NB}11.9${NB}GB` },
  ]);
  // now and after over the same titles, those with an estimate, as the report's totals are
  const two = rowsScope([a, row({ itemId: 'b', packageBytes: 41 * GB, estimatedBytes: null })]);
  assert.deepEqual(two, { titles: 2, name: null, packageBytes: 59 * GB, estimatedBytes: 12 * GB, withoutEstimate: 1 });
  assert.deepEqual(confirmFacts(two), [
    { label: 'packages now', value: `59${NB}GB` },
    { label: 'packages after', value: `≈${NB}12${NB}GB` },
    { label: 'without estimate', value: '1' },
  ]);
  // none with an estimate: no sizes to compare, how many have none (a fact, not a sentence)
  const none = confirmFacts(rowsScope([row({ itemId: 'c', estimatedBytes: null }), row({ itemId: 'd', estimatedBytes: null })]));
  assert.deepEqual(none.at(-1), { label: 'without estimate', value: '2' });
  assert.ok(none.every((f) => !/have no estimate|has no estimate/.test(f.value)));
  // every match: the report's totals over all of them the queue would take
  const all = matchingScope({ titles: 248, originalBytes: 9e12, packageBytes: 5.93e12, estimatedBytes: 1.3e12, withoutEstimate: 3, fingerprint: 'x' });
  assert.equal(all.titles, 248);
  assert.deepEqual(confirmFacts(all), [
    { label: 'packages now', value: `5.9${NB}TB` },
    { label: 'packages after', value: `≈${NB}1.3${NB}TB` },
    { label: 'without estimate', value: '3' },
  ]);
  assert.deepEqual(confirmFacts({ ...all, withoutEstimate: 0 }), [
    { label: 'packages now', value: `5.9${NB}TB` },
    { label: 'packages after', value: `≈${NB}1.3${NB}TB` },
  ]);
  // no package: the size after only; no estimate: now, and how many have none (1)
  assert.deepEqual(confirmFacts(rowsScope([row({ packageBytes: null, estimatedBytes: 7.1 * GB })])).slice(1), [{ label: 'package after', value: `≈${NB}7.1${NB}GB` }]);
  assert.deepEqual(confirmFacts(rowsScope([row({ packageBytes: 78.8 * GB, estimatedBytes: null })])).slice(1), [
    { label: 'package now', value: `78.8${NB}GB` },
    { label: 'without estimate', value: '1' },
  ]);
  assert.deepEqual(confirmFacts({ titles: 3, name: null, packageBytes: 0, estimatedBytes: null, withoutEstimate: 0 }), []);
});

test('under the summary, in the confirm’s words, the titles its packages now and after leave out, each once', () => {
  const by = (rule: ComplianceSummary['rule'], withoutEstimate: number): ComplianceSummary => ({
    rule,
    titles: 12,
    packageBytes: 59 * GB,
    estimatedBytes: 12 * GB,
    withoutEstimate,
    evaluated: true,
  });
  // 3 and 2 of the rows, 4 titles: one breaks both rules, and is counted once
  const summary = [by('NO_SURROUND', 3), by('VIDEO_NOT_HEVC', 2), by('OVER_SIZE_CAP', 0)];
  assert.equal(summaryWithoutEstimate(null, { withoutEstimate: 4 }, undefined), 4);
  assert.equal(summaryWithoutEstimate([], { withoutEstimate: 4 }, undefined), 4);
  assert.deepEqual(summaryNote(summary, 4), [{ name: 'without estimate', value: '4' }]);
  assert.deepEqual(summaryNote(summary, 1), [{ name: 'without estimate', value: '1' }]);
  assert.deepEqual(summaryNote(summary, 2409), [{ name: 'without estimate', value: '2,409' }]);
  // a rule picked lists its titles alone, the summary stays every rule's:
  // the read of every rule's beside the report counts them
  assert.equal(summaryWithoutEstimate(['VIDEO_NOT_HEVC'], { withoutEstimate: 2 }, { withoutEstimate: 4 }), 4);
  assert.equal(summaryWithoutEstimate(['VIDEO_NOT_HEVC'], { withoutEstimate: 2 }, undefined), null);
  assert.deepEqual(summaryNote(summary, null), []);
  // none left out: no fact
  assert.deepEqual(summaryNote([by('NO_SURROUND', 0), by('VIDEO_NOT_HEVC', 0)], 0), []);
  assert.deepEqual(summaryNote([by('NO_SURROUND', 0)], 3), []);
  assert.deepEqual(summaryNote(summary, 0), []);
  assert.deepEqual(summaryNote([], 0), []);
});

const result = (r: Partial<Parameters<typeof queuedToasts>[0]>) => ({
  queued: 0,
  alreadyQueued: 0,
  skipped: 0,
  skippedTitles: [],
  message: '',
  queuedText: null,
  alreadyText: null,
  notQueuedText: null,
  ...r,
});

test('after queueing, the toasts are katalog-manager’s: what was queued, then, plain, what the queue held already', () => {
  assert.deepEqual(queuedToasts(result({ queued: 12, queuedText: '12 titles queued to be processed again' })), [
    { state: 'success', text: '12 titles queued to be processed again' },
  ]);
  assert.deepEqual(
    queuedToasts(result({ queued: 10, alreadyQueued: 3, queuedText: '10 titles queued to be processed again', alreadyText: '3 titles already in the queue' })),
    [
      { state: 'success', text: '10 titles queued to be processed again' },
      { state: 'neutral', text: '3 titles already in the queue' },
    ],
  );
  // nothing queued: no success toast
  assert.deepEqual(queuedToasts(result({ alreadyQueued: 1, alreadyText: '1 title already in the queue' })), [
    { state: 'neutral', text: '1 title already in the queue' },
  ]);
  // titles not queued are no toast: the banner says it
  assert.deepEqual(queuedToasts(result({ skipped: 4, notQueuedText: '4 titles weren’t queued: they have no file.' })), []);
  assert.deepEqual(queuedToasts(result({ notQueuedText: 'Nothing was queued: no title was selected.' })), []);
});

test('each toast is shown with its state', () => {
  const shown: [string, { state: string }][] = [];
  showQueued(result({ queued: 10, alreadyQueued: 3 }), (text, o) => shown.push([text, o]));
  assert.deepEqual(shown, [
    ['10 titles queued to be processed again', { state: 'success' }],
    ['3 titles already in the queue', { state: 'neutral' }],
  ]);
});

test('a server that counts without saying it gets the toasts in the same words from the counts', () => {
  assert.deepEqual(queuedToasts(result({ queued: 12 })), [{ state: 'success', text: '12 titles queued to be processed again' }]);
  assert.deepEqual(queuedToasts(result({ queued: 1, alreadyQueued: 1, alreadyText: '  ' })), [
    { state: 'success', text: '1 title queued to be processed again' },
    { state: 'neutral', text: '1 title already in the queue' },
  ]);
  assert.deepEqual(queuedToasts(result({ queued: 2409, alreadyQueued: 3 })).map((t) => t.text), [
    '2,409 titles queued to be processed again',
    '3 titles already in the queue',
  ]);
  assert.deepEqual(queuedToasts(result({})), []);
});

const ruddlow = { itemId: 'm2', title: 'Ruddlow Hill (1991)', reason: 'its original was deleted after packaging' };
const tarsby = { itemId: 'm7', title: 'Tarsby Road (2008)', reason: 'its original was deleted after packaging' };

test('a request for every match refused, as the matches changed: the toolbar offers them again', () => {
  assert.equal(refusedMatching(result({ notQueuedText: 'Nothing was queued: the matching titles changed, from 40 to 42.' })), true);
  assert.equal(refusedMatching(result({ notQueuedText: 'Nothing was queued: the matching titles changed.' })), true);
  assert.equal(refusedMatching(result({ queued: 40, queuedText: '40 titles queued to be processed again' })), false);
  assert.equal(refusedMatching(result({ alreadyQueued: 1, alreadyText: '1 title already in the queue', notQueuedText: null })), false);
  assert.equal(refusedMatching(result({})), false);
});

test('titles the queue didn’t take are a warning banner in katalog-manager’s words, each one and why under details', () => {
  assert.deepEqual(
    notQueuedBanner(result({ queued: 9, skipped: 2, skippedTitles: [ruddlow, tarsby], notQueuedText: '2 titles weren’t queued: their originals were deleted after packaging.' })),
    {
      text: 'couldn’t queue 2 titles',
      detail:
        '2 titles weren’t queued: their originals were deleted after packaging.\nRuddlow Hill (1991): its original was deleted after packaging\nTarsby Road (2008): its original was deleted after packaging',
    },
  );
  // nothing queued at all, for want of a title: the console's words as the banner, the server's under details
  assert.deepEqual(notQueuedBanner(result({ notQueuedText: 'Nothing was queued: no title was selected.' })), {
    text: 'couldn’t queue the titles',
    detail: 'Nothing was queued: no title was selected.',
  });
  assert.deepEqual(notQueuedBanner(result({ notQueuedText: 'Nothing was queued: no title fits the filter anymore.' })), {
    text: 'couldn’t queue the titles',
    detail: 'Nothing was queued: no title fits the filter anymore.',
  });
  assert.equal(notQueuedBanner(result({ queued: 4, queuedText: '4 titles queued to be processed again' })), null);
  assert.equal(notQueuedBanner(result({ notQueuedText: ' ' })), null);
});

test('the banner’s count of titles is a count in the page’s way (1,200, not 1200), and 1 is "the title"', () => {
  assert.equal(notQueuedBanner(result({ skipped: 1200, notQueuedText: 'Nothing was queued.' }))?.text, 'couldn’t queue 1,200 titles');
  assert.equal(notQueuedBanner(result({ skipped: 2, notQueuedText: 'Nothing was queued.' }))?.text, 'couldn’t queue 2 titles');
  assert.equal(notQueuedBanner(result({ skipped: 1, notQueuedText: 'Nothing was queued.' }))?.text, 'couldn’t queue the title');
});

test('a server that counts titles skipped without saying it gets the banner from the count', () => {
  assert.deepEqual(notQueuedBanner(result({ skipped: 1, skippedTitles: [{ ...ruddlow, reason: 'its original was deleted after packaging.' }] })), {
    text: 'couldn’t queue the title',
    detail: 'Ruddlow Hill (1991): its original was deleted after packaging',
  });
  const disc = { itemId: 'e1', title: 'Pellam Bay · S01E02 · Chapter 2', reason: 'its file is a disc image' };
  assert.deepEqual(notQueuedBanner(result({ queued: 9, skipped: 3, skippedTitles: [ruddlow, tarsby, disc] })), {
    text: 'couldn’t queue 3 titles',
    detail:
      'Ruddlow Hill (1991): its original was deleted after packaging\nTarsby Road (2008): its original was deleted after packaging\nPellam Bay · S01E02 · Chapter 2: its file is a disc image',
  });
  // a count without the titles: katalog-manager's message under details
  assert.deepEqual(notQueuedBanner(result({ skipped: 2, message: '2 titles skipped: they have no file.' })), {
    text: 'couldn’t queue 2 titles',
    detail: '2 titles skipped: they have no file.',
  });
  assert.equal(notQueuedBanner(result({ queued: 4 })), null);
});

// ---- sizes

test('a header sorts its column the way it goes at first, and pressed again the other way', () => {
  assert.deepEqual(DEFAULT_ORDER, { sort: 'PACKAGE_SIZE', descending: true });
  assert.deepEqual(nextOrder(DEFAULT_ORDER, 'PACKAGE_SIZE'), { sort: 'PACKAGE_SIZE', descending: false });
  assert.deepEqual(nextOrder(DEFAULT_ORDER, 'SAVING'), { sort: 'SAVING', descending: true });
  assert.deepEqual(nextOrder(DEFAULT_ORDER, 'VIDEO_BITRATE'), { sort: 'VIDEO_BITRATE', descending: true });
  // titles from A
  assert.deepEqual(nextOrder(DEFAULT_ORDER, 'TITLE'), { sort: 'TITLE', descending: false });
  assert.deepEqual(nextOrder({ sort: 'TITLE', descending: false }, 'TITLE'), { sort: 'TITLE', descending: true });
});

test('the data table shows the order, and a press of its header asks for the order nextOrder gives', () => {
  assert.deepEqual(tableSort(DEFAULT_ORDER), { columnId: 'PACKAGE_SIZE', direction: 'descending' });
  assert.deepEqual(tableSort({ sort: 'TITLE', descending: false }), { columnId: 'TITLE', direction: 'ascending' });
  // the data table turns the column it sorts by the other way, and another the way SORT_FIRST says
  const press = (o: ComplianceOrder, column: ComplianceSort) => {
    const now = tableSort(o);
    const direction = now.columnId === column ? (now.direction === 'ascending' ? 'descending' : 'ascending') : SORT_FIRST[column];
    return orderOf({ columnId: column, direction }, o);
  };
  for (const column of Object.keys(SORT_FIRST) as ComplianceSort[]) {
    for (const o of [DEFAULT_ORDER, { sort: 'TITLE', descending: false } as ComplianceOrder, { sort: column, descending: true }]) {
      assert.deepEqual(press(o, column), nextOrder(o, column), `${o.sort} ${o.descending} then ${column}`);
    }
  }
  // a column that sorts nothing keeps the order
  assert.equal(orderOf({ columnId: 'audio', direction: 'ascending' }, DEFAULT_ORDER), DEFAULT_ORDER);
});

test('the CSV asks for the filter and the order the table shows, and is named by the kind and the check’s time', () => {
  assert.equal(csvQuery(DEFAULT_FILTER, DEFAULT_ORDER), 'kind=MOVIE&sort=PACKAGE_SIZE&descending=true');
  assert.equal(
    csvQuery({ kind: '', rules: ['NO_SURROUND', 'OVER_SIZE_CAP'], search: ' pine ' }, { sort: 'TITLE', descending: false }),
    'rules=OVER_SIZE_CAP%2CNO_SURROUND&search=pine&sort=TITLE&descending=false',
  );
  // beside the GraphQL endpoint, wherever it is
  assert.equal(csvUrl('/api/manage', DEFAULT_FILTER, DEFAULT_ORDER), '/api/manage/compliance.csv?kind=MOVIE&sort=PACKAGE_SIZE&descending=true');
  assert.equal(csvUrl('https://catalog.example/', DEFAULT_FILTER, DEFAULT_ORDER), 'https://catalog.example/compliance.csv?kind=MOVIE&sort=PACKAGE_SIZE&descending=true');
  // as katalog-manager names it, in UTC, for a response that doesn't
  assert.equal(csvFileName('MOVIE', '2026-10-26T13:43:09Z'), 'rules-movies-2026-10-26T1343Z.csv');
  assert.equal(csvFileName('EPISODE', '2026-10-26T13:43:09Z'), 'rules-episodes-2026-10-26T1343Z.csv');
  assert.equal(csvFileName('', '2026-10-26T13:43:09Z'), 'rules-all-2026-10-26T1343Z.csv');
  // never checked: the time of the download
  assert.equal(csvFileName('MOVIE', null, new Date(Date.UTC(2026, 0, 2, 3, 4))), 'rules-movies-2026-01-02T0304Z.csv');
});

test('the name the server gives a download, as Content-Disposition writes it', () => {
  assert.equal(dispositionName('attachment; filename=rules-movies-2026-10-26T1412Z.csv'), 'rules-movies-2026-10-26T1412Z.csv');
  assert.equal(dispositionName('attachment; filename="rules all.csv"'), 'rules all.csv');
  assert.equal(dispositionName('attachment; filename="a \\"b\\".csv"'), 'a "b".csv');
  assert.equal(dispositionName("attachment; filename*=utf-8''r%C3%A8gles.csv"), 'règles.csv');
  assert.equal(dispositionName("attachment; filename*=utf-8''%E0%A4%A; filename=plain.csv"), 'plain.csv');
  // only a name, never a path
  assert.equal(dispositionName('attachment; filename="../../etc/rules.csv"'), 'rules.csv');
  assert.equal(dispositionName('attachment'), null);
  assert.equal(dispositionName(null), null);
});

test('a running check is a fact "check" → "running", a status, before the facts the server still sends', () => {
  const at = new Date(2026, 11, 15, 0, 12).toISOString();
  const running = { name: 'check', value: 'running', state: 'information' };
  assert.deepEqual(checkFactsNow(true, at, 4826, 281), [
    running,
    { name: 'last check', value: '15 dec 2026, 00:12' },
    { name: 'titles checked', value: '4,826' },
    { name: 'break a rule', value: '281' },
  ]);
  // a value the server doesn't send is left out; a zero stays
  assert.deepEqual(checkFactsNow(true, at, 0, null).map((f) => f.name), ['check', 'last check', 'titles checked']);
  assert.deepEqual(checkFactsNow(true, at, 5, 0).map((f) => f.value), ['running', '15 dec 2026, 00:12', '5', '0']);
  // a first check: nothing was ever read, so the one fact
  assert.deepEqual(checkFactsNow(true, null, 0, 0), [running]);
  assert.deepEqual(checkFactsNow(true, null, null, undefined), [running]);
  // not running: the three facts as they were
  assert.deepEqual(checkFactsNow(false, at, 4826, 281), checkFacts(at, 4826, 281));
  // the status term is one of the fixed list
  assert.ok((EPISODE_STATES as readonly string[]).includes(CHECK_RUNNING.value));
});

test('the rules the server does not judge: one fact with their count, the server’s lines as details; none, nothing', () => {
  assert.equal(notJudgedBanner([]), null);
  const a = 'A worker does not report the size it allows, so it can’t be checked.';
  const b = 'Another worker has not reported what it keeps.';
  assert.deepEqual(notJudgedBanner([a]), { fact: { name: 'not judged', value: '1' }, details: [a] });
  assert.deepEqual(notJudgedBanner([b, a]), { fact: { name: 'not judged', value: '2' }, details: [b, a] });
});

test('the check is three facts, each a name and its value: when, the titles checked, the titles that break a rule', () => {
  const at = new Date(2026, 11, 15, 0, 12).toISOString();
  assert.deepEqual(checkFacts(at, 4826, 281), [
    { name: 'last check', value: '15 dec 2026, 00:12' },
    { name: 'titles checked', value: '4,826' },
    { name: 'break a rule', value: '281' },
  ]);
  // none is "0", an unknown value a dash; the names don't change with the count
  assert.deepEqual(checkFacts(at, 1, 0).map((f) => f.value), ['15 dec 2026, 00:12', '1', '0']);
  assert.deepEqual(checkFacts(null, null, undefined), [
    { name: 'last check', value: '—' },
    { name: 'titles checked', value: '—' },
    { name: 'break a rule', value: '—' },
  ]);
});

test('sizes as chino’s downloads write them: decimal, GB with one decimal and no trailing zero, MB below 1 GB', () => {
  assert.equal(fmtBytes(1.4 * GB), `1.4${NB}GB`);
  assert.equal(fmtBytes(18 * GB), `18${NB}GB`);
  assert.equal(fmtBytes(12.44 * GB), `12.4${NB}GB`);
  assert.equal(fmtBytes(724e6), `724${NB}MB`);
  assert.equal(fmtBytes(281.4e6), `281${NB}MB`);
  // 999.6 MB rounds to a GB, not "1000 MB"
  assert.equal(fmtBytes(999.6e6), `1${NB}GB`);
  // never "0 MB" for something there is
  assert.equal(fmtBytes(1), `1${NB}MB`);
  assert.equal(fmtBytes(0), `0${NB}MB`);
  // decimal units: 1 GiB is 1.1 GB
  assert.equal(fmtBytes(1024 ** 3), `1.1${NB}GB`);
  // past 1,000 GB the same rule in TB
  assert.equal(fmtBytes(999.4 * GB), `999.4${NB}GB`);
  assert.equal(fmtBytes(999.96 * GB), `1${NB}TB`);
  assert.equal(fmtBytes(6.43e12), `6.4${NB}TB`);
  for (const none of [null, undefined, NaN, -1, Infinity]) assert.equal(fmtBytes(none), '—', String(none));
  assert.equal(sizeText(0), '—');
  assert.equal(sizeText(2 * GB), `2${NB}GB`);
});

// ---- the report's states

const gqlError = (message: string) => Object.assign(new Error(message), { name: 'GqlError' });

test('an older katalog-manager’s validation errors read as a catalog service without the rules check, its name under details', () => {
  assert.equal(notCheckedHere('Unknown type "ComplianceKind".; Cannot query field "libraryCompliance" on type "Query".'), true);
  assert.equal(notCheckedHere('Unknown type "ComplianceRule".'), true);
  assert.equal(notCheckedHere('Cannot query field "queueReworkMatching" on type "Mutation".'), true);
  assert.equal(notCheckedHere('Cannot query field "matching" on type "ComplianceReport".'), false);
  assert.equal(notCheckedHere(null), false);
  assert.deepEqual(loadFailure(gqlError('Cannot query field "libraryCompliance" on type "Query".')), {
    title: 'couldn’t load the rules',
    reason: 'server too old',
    retry: false,
    detail: 'katalog-manager: Cannot query field "libraryCompliance" on type "Query".',
  });
});

test('a list that couldn’t load says why, by the HTTP status, the reason only', () => {
  const why = (e: unknown) => loadFailure(e).reason;
  assert.equal(why(new TypeError('Failed to fetch')), 'server not reachable');
  assert.equal(why(new Error('katalog-manager 408')), 'server not reachable');
  assert.equal(why(new Error('katalog-manager 429')), 'server busy');
  assert.equal(why(new Error('katalog-manager 500')), 'server problem');
  assert.equal(why(new Error('katalog-manager 502')), 'server problem');
  // a 404 is "not found" here as everywhere: one classifier
  assert.equal(why(new Error('katalog-manager 404')), 'not found');
  assert.equal(why(new Error('katalog-manager 400')), 'rejected');
  assert.deepEqual(loadFailure(new Error('katalog-manager 403')), { title: 'you don’t have access to this', reason: '', retry: false, detail: 'HTTP 403' });
  assert.equal(loadFailure(new Error('katalog-manager 502')).detail, 'HTTP 502');
  assert.equal(loadFailure(new Error('katalog-manager 502')).title, 'couldn’t load the rules');
  // a query this katalog-manager doesn't take, and a problem it ran into
  assert.equal(why(gqlError('Cannot query field "matching" on type "ComplianceReport".')), 'rejected');
  assert.equal(why(gqlError('pq: connection refused')), 'server problem');
  assert.equal(loadFailure(gqlError('pq: connection refused')).detail, 'pq: connection refused');
  assert.equal(why('something else'), 'server problem');
});

test('a list that couldn’t load has the cause reasonOf gives every other failure, and a server too old cannot be tried again', () => {
  const inputs: unknown[] = [
    new Error('katalog-manager 502'),
    new Error('katalog-manager 429'),
    new Error('katalog-manager 408'),
    new TypeError('Failed to fetch'),
    new Error('katalog-manager 400'),
    new Error('katalog-manager 404'),
    gqlError('Cannot query field "matching" on type "ComplianceReport".'),
    gqlError('Cannot query field "libraryCompliance" on type "Query".'),
    gqlError('pq: connection refused'),
    'something else',
  ];
  for (const e of inputs) {
    const why = loadFailure(e);
    assert.equal(why.reason, reasonOf(e).reason, String(e));
    assert.equal(why.detail, reasonOf(e).details, String(e));
    assert.equal(why.retry, reasonOf(e).reason !== 'server too old', String(e));
  }
  // an older server's schema: also where the error is no GqlError
  assert.equal(loadFailure(new Error('Unknown type "ComplianceRule".')).reason, 'server too old');
});

test('a refresh that failed says when the list on the screen was loaded, as a date, with the cause as a term', () => {
  const at = Date.parse('2026-10-26T12:00:00Z');
  const loaded = fmtTime(new Date(at).toISOString());
  assert.deepEqual(staleFacts(at, new Error('katalog-manager 502')), [
    { name: 'loaded', value: loaded },
    { name: 'cause', value: 'server problem' },
    { name: 'details', value: 'HTTP 502' },
  ]);
  assert.match(loaded, /^26 oct 2026, \d\d:\d\d$/);
  // no time known: no fact of it
  assert.deepEqual(staleFacts(null, new TypeError('Failed to fetch')).map((f) => f.name), ['cause', 'details']);
  assert.equal(staleFacts(null, new TypeError('Failed to fetch'))[0].value, 'server not reachable');
  // the server refused the admin: the cause is "not allowed", never empty
  assert.deepEqual(staleFacts(null, new Error('katalog-manager 403')), [
    { name: 'cause', value: 'not allowed' },
    { name: 'details', value: 'HTTP 403' },
  ]);
});

test('a request for every match refused, as the matches changed, is a banner with a cause and the server’s words under details', () => {
  assert.deepEqual(refusedBanner(result({ notQueuedText: 'Nothing was queued: the matching titles changed, from 20 to 19.' })), {
    text: 'couldn’t queue the titles',
    facts: [
      { name: 'cause', value: 'titles changed' },
      { name: 'details', value: 'Nothing was queued: the matching titles changed, from 20 to 19.' },
    ],
  });
  // no words from the server: the cause alone
  assert.deepEqual(refusedBanner(result({})).facts, [{ name: 'cause', value: 'titles changed' }]);
});

test('nothing queued is the dialog’s failure, with katalog-manager’s reason under details; a toast or a banner of the page otherwise', () => {
  // every title skipped: the dialog stays, each title and why under details
  assert.deepEqual(queueFailure(result({ skipped: 1, skippedTitles: [ruddlow], notQueuedText: '1 title wasn’t queued: its original was deleted after packaging.' }), 1, false), {
    text: 'couldn’t queue the title',
    details: '1 title wasn’t queued: its original was deleted after packaging.\nRuddlow Hill (1991): its original was deleted after packaging',
  });
  assert.equal(queueFailure(result({ skipped: 2, skippedTitles: [ruddlow, tarsby], notQueuedText: '2 titles weren’t queued.' }), 2, false)?.text, 'couldn’t queue the titles');
  // nothing asked for: the server's reason, or its message
  assert.deepEqual(queueFailure(result({ notQueuedText: 'Nothing was queued: no title was selected.' }), 3, false), {
    text: 'couldn’t queue the titles',
    details: 'Nothing was queued: no title was selected.',
  });
  assert.deepEqual(queueFailure(result({ message: 'busy' }), 3, false), { text: 'couldn’t queue the titles', details: 'busy' });
  assert.deepEqual(queueFailure(result({}), 1, false), { text: 'couldn’t queue the title', details: null });
  // something queued, or in the queue already: not a failure of the dialog
  assert.equal(queueFailure(result({ queued: 3, skipped: 1, skippedTitles: [ruddlow], notQueuedText: '1 title wasn’t queued.' }), 4, false), null);
  assert.equal(queueFailure(result({ alreadyQueued: 2, alreadyText: '2 titles already in the queue' }), 2, false), null);
  // every match refused because the matches changed: the toolbar offers them again
  assert.equal(queueFailure(result({ notQueuedText: 'Nothing was queued: the matching titles changed.' }), 40, true), null);
  assert.equal(queueFailure(result({ notQueuedText: 'Nothing was queued: the matching titles changed.' }), 40, false)?.text, 'couldn’t queue the titles');
});

test('the check is running, done, or never ran', () => {
  assert.equal(checkState({ evaluating: true, evaluatedAt: null }), 'checking');
  assert.equal(checkState({ evaluating: false, evaluatedAt: '2026-10-26T08:00:00Z' }), 'checked');
  assert.equal(checkState({ evaluating: false, evaluatedAt: null }), 'never');
});

test('a search that matches no title has no check time of its own, and the check has run all the same', () => {
  // katalog-manager's evaluatedAt is of the filter's kind and search: none
  // here; the unfiltered read counts every title checked
  const none = { evaluating: false, evaluatedAt: null, notEvaluated: [] };
  const search = { ...DEFAULT_FILTER, search: 'zzz' };
  assert.equal(everChecked(none, 4826, search), true);
  assert.equal(checkState(none, everChecked(none, 4826, search)), 'checked');
  assert.deepEqual(emptyState(none, search, true), {
    kind: 'nomatch',
    title: 'no matches',
    text: null,
  });
  // a kind none of whose titles was checked: no matches too
  assert.equal(emptyState(none, DEFAULT_FILTER, true)?.kind, 'nomatch');
  // the report's own time, whatever the unfiltered read says
  assert.equal(everChecked({ evaluatedAt: '2026-10-26T08:00:00Z' }, undefined, DEFAULT_FILTER), true);
  // until the unfiltered read is in, a search is typed only into the filters
  // of a list the check has looked at
  assert.equal(everChecked(none, null, search), true);
  assert.equal(everChecked(none, undefined, search), true);
});

test('before the check has looked at any title, the tab is its not-checked state alone', () => {
  const none = { evaluating: false, evaluatedAt: null, notEvaluated: [] };
  // no title of any kind checked: never, whatever the filter
  assert.equal(everChecked(none, 0, DEFAULT_FILTER), false);
  assert.equal(everChecked(none, 0, { ...DEFAULT_FILTER, search: 'zzz' }), false);
  assert.equal(checkState(none, false), 'never');
  assert.deepEqual(emptyState(none, DEFAULT_FILTER, false), {
    kind: 'unknown',
    title: 'not checked',
    text: null,
  });
  // until the unfiltered read is in, and no search was typed: never
  assert.equal(everChecked(none, null, DEFAULT_FILTER), false);
  // the first check runs: the check's line says so, and nothing else shows
  assert.equal(checkState({ ...none, evaluating: true }, false), 'checking');
  assert.equal(emptyState({ ...none, evaluating: true }, DEFAULT_FILTER, false), null);
  // once it has looked at one, the report's time says so before the
  // unfiltered read is read again
  assert.equal(everChecked({ evaluatedAt: '2026-10-26T08:00:00Z' }, 0, DEFAULT_FILTER), true);
});

test('with no title listed, the table’s place says which kind of empty it is', () => {
  const checked = { evaluating: false, evaluatedAt: '2026-10-26T08:00:00Z', notEvaluated: [] };
  assert.deepEqual(emptyState(checked, DEFAULT_FILTER), { kind: 'done', title: 'nothing breaks the rules', text: 'Every movie follows the rules.' });
  assert.equal(emptyState(checked, { ...DEFAULT_FILTER, kind: 'EPISODE' })?.text, 'Every episode follows the rules.');
  assert.equal(emptyState(checked, CLEARED_FILTER)?.text, 'Every title follows the rules.');
  assert.equal(
    emptyState({ ...checked, notEvaluated: ['The transcoder hasn’t reported its rules.'] }, DEFAULT_FILTER)?.text,
    'Every movie follows the rules that were checked.',
  );
  assert.deepEqual(emptyState(checked, { ...DEFAULT_FILTER, search: 'pine' }), {
    kind: 'nomatch',
    title: 'no matches',
    text: null,
  });
  assert.equal(emptyState(checked, { ...DEFAULT_FILTER, rules: ['NO_SURROUND'] })?.kind, 'nomatch');
  assert.deepEqual(emptyState({ ...checked, evaluatedAt: null }, DEFAULT_FILTER), {
    kind: 'unknown',
    title: 'not checked',
    text: null,
  });
  // the first check runs: the facts line says so, nothing more
  assert.equal(emptyState({ ...checked, evaluatedAt: null, evaluating: true }, DEFAULT_FILTER), null);
});

test('the tab reads the report again while a check runs, and slowly while the queue holds titles', () => {
  const idle = { queued: 0, processing: 0, processed: 9, failed: 1 };
  assert.equal(pollMs(null, []), 0);
  assert.equal(pollMs({ evaluating: true, queue: idle }, []), 5_000);
  assert.equal(pollMs({ evaluating: false, queue: idle }, [{ queue: 'sent' }]), 30_000);
  assert.equal(pollMs({ evaluating: false, queue: { ...idle, processing: 2 } }, []), 30_000);
  assert.equal(pollMs({ evaluating: false, queue: idle }, [{ queue: 'done' }, { queue: 'failed' }]), 0);
});

test('a page loaded after adds the rows not shown yet; a worker is headed by its word', () => {
  assert.deepEqual(appendRows([a, b], [b, c]).map((r) => r.itemId), ['a', 'b', 'c']);
  assert.equal(workerName('transcoder', { worker: 'transcoder' }), 'transcoder');
  assert.equal(workerName('packager', { worker: 'packager-hls' }), 'packager (packager-hls)');
});

test('after a sort change with no filter, ticked titles further down the list are not hidden by filters', () => {
  const s = run({ type: 'row', row: a, on: true, loaded: page }, { type: 'row', row: b, on: true, loaded: page });
  // the same list in another order: the ticked titles are no longer among the rows loaded
  const resorted = [row({ itemId: 'x' }), row({ itemId: 'y' })];
  assert.equal(hiddenCount(s, resorted, CLEARED_FILTER), 0);
  // and with the kind the view opens on, which they are of
  assert.equal(hiddenCount(s, resorted, DEFAULT_FILTER), 0);
  assert.deepEqual(hiddenFacts(selectedCount(s, 99), hiddenCount(s, resorted, DEFAULT_FILTER)), [{ name: 'hidden by filters', value: '0' }]);
  // a title shown is never hidden
  assert.equal(hiddenCount(s, [a], { ...DEFAULT_FILTER, search: 'zzz' }), 1);
});

test('a filter that leaves a ticked title out counts it: by kind, by the rules picked, by the search', () => {
  const movie = row({ itemId: 'm', findings: breaking('VIDEO_NOT_HEVC') });
  const episode = row({ itemId: 'e', kind: 'EPISODE', seriesTitle: 'Ossholm', title: 'Pilot', findings: breaking('NO_SURROUND') });
  const s = run({ type: 'row', row: movie, on: true, loaded: [movie] }, { type: 'row', row: episode, on: true, loaded: [episode] });
  const none: ComplianceRow[] = [];
  assert.equal(hiddenCount(s, none, CLEARED_FILTER), 0);
  assert.equal(hiddenCount(s, none, { ...CLEARED_FILTER, kind: 'MOVIE' }), 1);
  assert.equal(hiddenCount(s, none, { ...CLEARED_FILTER, kind: 'EPISODE' }), 1);
  assert.equal(hiddenCount(s, none, { ...CLEARED_FILTER, rules: ['VIDEO_NOT_HEVC'] }), 1);
  assert.equal(hiddenCount(s, none, { ...CLEARED_FILTER, rules: ['VIDEO_NOT_HEVC', 'NO_SURROUND'] }), 0);
  // the search reads the series' name and the title's, in any case
  assert.equal(hiddenCount(s, none, { ...CLEARED_FILTER, search: 'OSSHOLM' }), 1);
  assert.equal(hiddenCount(s, none, { ...CLEARED_FILTER, search: 'station' }), 1);
  assert.equal(hiddenCount(s, none, { ...CLEARED_FILTER, search: 'pilot' }), 1);
  // a filter and a sort change together: only the title the filter leaves out is counted
  assert.equal(hiddenCount(s, [row({ itemId: 'z' })], { ...CLEARED_FILTER, kind: 'MOVIE' }), 1);
  assert.equal(leavesOut({ ...CLEARED_FILTER, kind: 'MOVIE' }, movie), false);
  assert.equal(leavesOut({ ...CLEARED_FILTER, kind: 'MOVIE' }, episode), true);
  // every match ticked: none is hidden
  assert.equal(hiddenCount({ mode: 'matching', key: 'k' }, none, { ...CLEARED_FILTER, kind: 'EPISODE' }), 0);
});

test('a search the browser and the server may read differently is not counted: the "hidden by filters" fact is left out', () => {
  const f = (search: string, more: Partial<ComplianceFilter> = {}) => ({ ...CLEARED_FILTER, search, ...more });
  const cafe = row({ itemId: 'c1', title: 'Café Nord', seriesTitle: null });
  const plain = row({ itemId: 'p1', title: 'Vellmar Station', seriesTitle: null });
  const strasse = row({ itemId: 's1', title: 'Grüne Straße', seriesTitle: null });
  const s = run({ type: 'row', row: cafe, on: true, loaded: [cafe] }, { type: 'row', row: plain, on: true, loaded: [plain] });
  // ASCII and umlauts agree: judged as before; an uncased mark or digit too
  assert.equal(filterJudges(f('vellmar'), plain), 'in');
  assert.equal(filterJudges(f('pellam'), plain), 'out');
  assert.equal(filterJudges(f('grüne'), row({ title: 'Grüne Täler', seriesTitle: null })), 'in');
  assert.equal(filterJudges(f('2019 – 3'), row({ title: 'Nord 2019 – 3', seriesTitle: null })), 'in');
  // a letter the two may lower-case differently, in the search or in a name: unknown
  assert.equal(filterJudges(f('café'), cafe), 'unknown');
  assert.equal(filterJudges(f('nord'), cafe), 'unknown');
  assert.equal(filterJudges(f('straße'), strasse), 'unknown');
  assert.equal(filterJudges(f('i'), row({ title: 'İstanbul', seriesTitle: null })), 'unknown');
  // no search: nothing unknown, whatever the letters
  assert.equal(filterJudges(f(''), cafe), 'in');
  // the kind or the rules leave it out whatever the search says
  assert.equal(filterJudges(f('café', { kind: 'EPISODE' }), cafe), 'out');
  // the count: known while every judgment is, else null, and the fact goes
  const onlyPlain = run({ type: 'row', row: plain, on: true, loaded: [plain] });
  assert.equal(hiddenCount(onlyPlain, [], f('pellam')), 1);
  assert.equal(hiddenCount(onlyPlain, [], f('station')), 0);
  assert.equal(hiddenCount(s, [], f('nord')), null);
  assert.equal(hiddenCount(s, [], f('nord', { kind: 'EPISODE' })), 2);
  assert.deepEqual(hiddenFacts(2, hiddenCount(s, [], f('nord'))), []);
  assert.deepEqual(hiddenFacts(1, hiddenCount(onlyPlain, [], f('pellam'))), [{ name: 'hidden by filters', value: '1' }]);
  // a title the search can't judge is not dropped when the list is read again
  const kept = select(s, { type: 'loaded', rows: [], filter: f('nord'), complete: true });
  assert.deepEqual(ids(kept), ['c1', 'p1']);
  assert.equal(leftCount(kept), 0);
});

test('the search leaves a title out unless its name alone or its series’ name alone holds it, trimmed, in any case', () => {
  const ep = row({ kind: 'EPISODE', seriesTitle: 'Pellam Bay', title: 'Chapter One' });
  const f = (search: string) => ({ ...CLEARED_FILTER, search });
  // across the boundary of the series' name and the title: left out
  assert.equal(leavesOut(f('y c'), ep), true);
  assert.equal(leavesOut(f('pellam bay chapter'), ep), true);
  // inside the title alone, inside the series' name alone: kept
  assert.equal(leavesOut(f('chapter o'), ep), false);
  assert.equal(leavesOut(f('lam ba'), ep), false);
  // a title with no series
  const movie = row({ title: 'Vellmar Station', seriesTitle: null });
  assert.equal(leavesOut(f('vellmar'), movie), false);
  assert.equal(leavesOut(f('r s'), movie), false);
  assert.equal(leavesOut(f('pellam'), movie), true);
  // upper and lower case
  assert.equal(leavesOut(f('PELLAM'), ep), false);
  assert.equal(leavesOut(f('cHaPtEr'), ep), false);
  // an umlaut
  const uml = row({ title: 'Grüne Täler', seriesTitle: null });
  assert.equal(leavesOut(f('GRÜNE'), uml), false);
  assert.equal(leavesOut(f('täl'), uml), false);
  assert.equal(leavesOut(f('grune'), uml), true);
  // spaces around the search are trimmed
  assert.equal(leavesOut(f('  chapter  '), ep), false);
  assert.equal(leavesOut(f(' bay '), ep), false);
  // an all-space or empty search leaves nothing out
  assert.equal(leavesOut(f('   '), ep), false);
  assert.equal(leavesOut(f(''), ep), false);
  // counted: the ticked episode is hidden by a search across the boundary
  const s = run({ type: 'row', row: ep, on: true, loaded: [ep] });
  assert.equal(hiddenCount(s, [], f('y c')), 1);
});

test('under a rules filter, a title with no findings is left out, and so is one whose findings hold none of the rules picked', () => {
  const rules: ComplianceFilter = { ...CLEARED_FILTER, rules: ['VIDEO_NOT_HEVC', 'NO_SURROUND'] };
  assert.equal(leavesOut(rules, row({ findings: [] })), true);
  assert.equal(leavesOut(rules, row({ findings: breaking('OVER_SIZE_CAP') })), true);
  assert.equal(leavesOut(rules, row({ findings: breaking('NO_SURROUND') })), false);
  assert.equal(leavesOut({ ...CLEARED_FILTER, rules: [] }, row({ findings: [] })), false);
});

test('scopeFacts: the by-rule table names the kind and the search that narrow it', () => {
  assert.deepEqual(scopeFacts('MOVIE', ''), [{ name: 'kind', value: 'movies' }]);
  assert.deepEqual(scopeFacts('EPISODE', ''), [{ name: 'kind', value: 'episodes' }]);
  assert.deepEqual(scopeFacts('', 'Alpha 1'), [{ name: 'search', value: 'Alpha 1' }]);
  assert.deepEqual(scopeFacts('MOVIE', ' Alpha '), [
    { name: 'kind', value: 'movies' },
    { name: 'search', value: 'Alpha' },
  ]);
  assert.deepEqual(scopeFacts('', ''), []);
  assert.deepEqual(scopeFacts('', '   '), []);
});
