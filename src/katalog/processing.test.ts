import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  scanStatusText,
  STEP_ORDER,
  attemptsText,
  retryAllAnswer,
  retryAllDialogFacts,
  retryAllFacts,
  retryAllOutcome,
  canRetry,
  adminViewHref,
  catalogItemHref,
  episodeState,
  failedName,
  failedTitle,
  inPipelineOrder,
  durationText,
  retryFacts,
  seasonFacts,
  seriesFacts,
  stepFacts,
  stepStatusText,
  episodeStateText,
  STEP_STATUSES,
  seasonsOf,
  stepLabel,
  stepOptions,
  stepTotal,
  timeoutText,
  withoutYear,
  type EpisodeRow,
} from './processing.ts';
import { EPISODE_STATES } from './words.ts';

test('a failed step’s item is three facts, a title, a series and a place, none joined', () => {
  assert.deepEqual(
    failedName({ itemTitle: 'Earthfall', seriesTitle: 'Pioneer One', seasonNumber: 12, episodeNumber: 104 }),
    { title: 'Earthfall', series: 'Pioneer One', place: 'S12E104', year: null },
  );
  assert.deepEqual(failedName({ itemTitle: 'Sintel' }), { title: 'Sintel', series: null, place: null, year: null });
  assert.deepEqual(failedName({ itemTitle: ' ', seriesTitle: ' ', seasonNumber: null, episodeNumber: 1 }), { title: '(untitled)', series: null, place: 'E01', year: null });
  for (const part of Object.values(failedName({ itemTitle: 'A', seriesTitle: 'B', seasonNumber: 1, episodeNumber: 2 }))) assert.ok(!String(part).includes('·'));
});

test('every step has a short label, and an unknown one keeps its name', () => {
  assert.deepEqual(
    STEP_ORDER.map(stepLabel),
    ['scan', 'metadata', 'intro lookup', 'chapters', 'fingerprints', 'black frames', 'silence', 'subtitles', 'transcode', 'package'],
  );
  assert.equal(stepLabel('rescan'), 'rescan');
  // the worker's own step name for the metadata step reads the same as tmdb's
  assert.equal(stepLabel('enrich'), 'metadata');
  assert.equal(stepLabel('tmdb'), 'metadata');
  const opts = stepOptions();
  assert.deepEqual(opts[0], { label: 'all steps', value: '' });
  assert.equal(opts.length, STEP_ORDER.length + 1);
  assert.deepEqual(opts[9], { label: 'transcode', value: 'transcode' });
});

test('steps come in pipeline order, an unknown one after, by name', () => {
  const got = inPipelineOrder([{ step: 'package' }, { step: 'zz' }, { step: 'tmdb' }, { step: 'aa' }, { step: 'subtitle' }]);
  assert.deepEqual(got.map((s) => s.step), ['tmdb', 'subtitle', 'package', 'aa', 'zz']);
});

test('only a failed step is offered a retry', () => {
  for (const status of ['pending', 'in_progress', 'done', 'skipped', 'not_applicable']) assert.equal(canRetry({ status }), false, status);
  assert.equal(canRetry({ status: 'failed' }), true);
});

test('a timeout reads in its largest unit', () => {
  assert.equal(timeoutText(900), '15 min');
  assert.equal(timeoutText(7200), '2 h');
  assert.equal(timeoutText(5400), '90 min');
});

test('attempts read of the policy’s when it is known', () => {
  assert.equal(attemptsText(2, 3), '2 of 3');
  assert.equal(attemptsText(2, null), '2');
  assert.equal(attemptsText(0), '0');
  // each count as the page's language writes it
  assert.equal(attemptsText(1200, 1500, 'de'), '1.200 of 1.500');
  assert.equal(attemptsText(1200, null, 'de'), '1.200');
});

test('a failed step’s item reads with its series and place', () => {
  assert.equal(failedTitle({ itemTitle: 'Earthfall', seriesTitle: 'Pioneer One', seasonNumber: 1, episodeNumber: 2 }), 'Pioneer One, S01E02, Earthfall');
  assert.equal(failedTitle({ itemTitle: 'Sintel' }), 'Sintel');
  assert.equal(failedTitle({ itemTitle: 'Pilot', seriesTitle: 'A Show', seasonNumber: null, episodeNumber: 1 }), 'A Show, E01, Pilot');
  assert.equal(failedTitle({ itemTitle: '' }), '(untitled)');
});

test('a movie’s year is a fact of its own and in its name; no other type’s year is said, and none where unknown', () => {
  const movie = { itemTitle: 'Sintel', itemType: 'movie', year: 2010 };
  assert.equal(failedName(movie).year, '2010');
  assert.equal(failedTitle(movie), 'Sintel, 2010');
  // an episode is told apart by its series and place; its year is the series'
  const episode = { itemTitle: 'Earthfall', itemType: 'episode', seriesTitle: 'Pioneer One', seasonNumber: 1, episodeNumber: 2, year: 2010 };
  assert.equal(failedName(episode).year, null);
  assert.equal(failedTitle(episode), 'Pioneer One, S01E02, Earthfall');
  // unknown, or a server without the field
  for (const year of [null, undefined]) {
    assert.equal(failedName({ ...movie, year }).year, null);
    assert.equal(failedTitle({ ...movie, year }), 'Sintel');
  }
});

test('only the refusal of the year reads the failed steps again without it', () => {
  assert.equal(withoutYear('Cannot query field "year" on type "FailedStep".'), true);
  assert.equal(withoutYear('Cannot query field "year" on type "Item".'), false);
  assert.equal(withoutYear('katalog-manager 502'), false);
  assert.equal(withoutYear(null), false);
});

test('the management app links an item to the catalog app beside it', () => {
  assert.equal(catalogItemHref('/katalog-manage', 'm1'), '/katalog/item/m1');
  assert.equal(catalogItemHref('/katalog-manage/', 'a b'), '/katalog/item/a%20b');
  assert.equal(catalogItemHref('/katalog', 'm1'), '/katalog/item/m1');
  assert.equal(catalogItemHref('', 'm1'), '/item/m1');
});

test('a step’s total counts every state', () => {
  assert.equal(
    stepTotal({ step: 'x', pending: 1, inProgress: 2, done: 3, failed: 4, skipped: 5, notApplicable: 6, retrying: 99, stalled: 99, timeoutSeconds: 1 }),
    21,
  );
});

test('a duration is written in the largest unit that holds it whole', () => {
  assert.equal(durationText(30), '30 s');
  assert.equal(durationText(60), '1 min');
  assert.equal(durationText(3600), '1 h');
  assert.equal(durationText(5400), '90 min');
  assert.equal(durationText(90), '90 s');
  assert.equal(durationText(86400), '1 d');
  assert.equal(durationText(0), '0 s');
  // hours do not wait for a day: 25 h is whole hours, not 1500 min
  assert.equal(durationText(90000), '25 h');
  assert.equal(durationText(7200), '2 h');
});

const policy = { automatic: true, maxAttempts: 3, backoffSeconds: 60, backoffMaxSeconds: 3600, intervalSeconds: 30 };

test('the retry policy is facts: on with its attempts, wait and interval, or off', () => {
  assert.deepEqual(retryFacts(policy), [
    { name: 'automatic retries', value: 'on' },
    { name: 'attempts', value: '3' },
    { name: 'wait', value: '1 min to 1 h' },
    { name: 'checked every', value: '30 s' },
  ]);
  assert.deepEqual(retryFacts({ ...policy, automatic: false }), [{ name: 'automatic retries', value: 'off' }]);
  assert.equal(retryFacts({ ...policy, maxAttempts: 1200 })[1].value, '1,200');
});

test('a step’s status is a term of the fixed list', () => {
  assert.deepEqual(
    ['done', 'in_progress', 'pending', 'failed', 'skipped', 'not_applicable'].map(stepStatusText),
    ['done', 'running', 'waiting', 'failed', 'skipped', 'not applicable'],
  );
  for (const t of ['done', 'in_progress', 'pending', 'failed', 'skipped', 'not_applicable']) assert.ok((STEP_STATUSES as readonly string[]).includes(stepStatusText(t)), t);
  // a status outside the list is "unknown", never its raw name
  assert.equal(stepStatusText('half_done'), 'unknown');
  assert.equal(stepStatusText(''), 'unknown');
  assert.equal(stepStatusText('constructor'), 'unknown');
});

test('an episode’s state is a term of the fixed list, sharing a step’s terms where the meaning is the same', () => {
  const raw = ['complete', 'processing', 'queued', 'pending', 'failed', 'partial_failure', 'not_applicable', 'unknown'];
  assert.deepEqual(raw.map(episodeStateText), ['done', 'running', 'waiting', 'waiting', 'failed', 'partly failed', 'not applicable', 'unknown']);
  for (const t of raw) assert.ok((EPISODE_STATES as readonly string[]).includes(episodeStateText(t)), t);
  // the words the overall status never sends (a step's or a scan's) are no episode state
  assert.deepEqual(['completed', 'done', 'in_progress'].map(episodeStateText), ['unknown', 'unknown', 'unknown']);
  // one list for one meaning: where an episode state is a step's, it is that step status's term
  for (const [raw, step] of [['pending', 'pending'], ['failed', 'failed'], ['not_applicable', 'not_applicable'], ['complete', 'done'], ['processing', 'in_progress'], ['queued', 'pending']]) {
    assert.equal(episodeStateText(raw), stepStatusText(step), raw);
  }
  // a state outside the list, an empty one, and none: unknown
  assert.equal(episodeStateText('half_done'), 'unknown');
  assert.equal(episodeStateText(''), 'unknown');
  assert.equal(episodeStateText(null), 'unknown');
  assert.equal(episodeStateText('toString'), 'unknown');
  // the step list's terms stay in the episode list
  for (const t of ['done', 'running', 'waiting', 'failed', 'not applicable']) assert.ok((EPISODE_STATES as readonly string[]).includes(t), t);
});

test('a scan’s status is a term of the step list; a value outside it, or none, reads unknown, never its raw name', () => {
  // the server sends exactly these three
  assert.deepEqual(['done', 'running', 'failed'].map(scanStatusText), ['done', 'running', 'failed']);
  for (const t of ['done', 'running', 'failed']) assert.ok((STEP_STATUSES as readonly string[]).includes(scanStatusText(t)), t);
  for (const raw of ['completed', 'pending', 'half_done', '', null, undefined, 'toString', 'complete']) assert.equal(scanStatusText(raw), 'unknown', String(raw));
});

test('a title’s header and a scan row show their status through the lists, never raw', () => {
  const item = readFileSync(new URL('./ItemDetail.tsx', import.meta.url), 'utf8');
  assert.match(item, /text=\{episodeStateText\(item\.overallStatus\.overallStatus\)\}/);
  const scan = readFileSync(new URL('./ScanView.tsx', import.meta.url), 'utf8');
  assert.match(scan, /text=\{scanStatusText\(r\.status\)\}/);
});

const run = { status: 'done', failures: 0, updatedAt: null, dispatchedAt: null, finishedAt: null };
const stamp = '2026-12-15T00:12:00';

test('a step’s facts: its failed attempts, and the one time of its status', () => {
  // each time reads as the console's date form
  assert.deepEqual(stepFacts({ ...run, status: 'failed', failures: 2, finishedAt: stamp }, 3), [
    { name: 'attempts', value: '2 of 3' },
    { name: 'failed', value: '15 dec 2026, 00:12' },
  ]);
  assert.deepEqual(stepFacts({ ...run, status: 'failed', failures: 2, finishedAt: stamp }, null)[0], { name: 'attempts', value: '2' });
  assert.deepEqual(stepFacts({ ...run, status: 'in_progress', updatedAt: stamp }, 3), [{ name: 'reported', value: '15 dec 2026, 00:12' }]);
  assert.deepEqual(stepFacts({ ...run, status: 'in_progress' }, 3), [{ name: 'reported', value: null }]);
  assert.deepEqual(stepFacts({ ...run, status: 'pending', dispatchedAt: stamp }, 3), [{ name: 'sent', value: '15 dec 2026, 00:12' }]);
  assert.deepEqual(stepFacts({ ...run, status: 'pending' }, 3), []);
  assert.deepEqual(stepFacts({ ...run, finishedAt: stamp }, 3), [{ name: 'finished', value: '15 dec 2026, 00:12' }]);
  assert.deepEqual(stepFacts(run, 3), []);
  // no sentence, no joined phrase, no relative time
  for (const f of stepFacts({ ...run, status: 'failed', failures: 1, finishedAt: stamp }, 3)) assert.doesNotMatch(f.value ?? '', / · |ago|\bin \d/);
});

const ep = (id: string, s: number | null, e: number | null, status: string | null, title = id): EpisodeRow => ({
  id,
  title,
  seasonNumber: s,
  episodeNumber: e,
  isPackaged: status === 'complete',
  overallStatus: status ? { overallStatus: status } : null,
});

test('a series’ episodes come in seasons, numbered first, then specials, then those without', () => {
  const seasons = seasonsOf([
    ep('s2e1', 2, 1, 'complete'),
    ep('s1e2', 1, 2, 'failed'),
    ep('sp1', 0, 1, 'queued'),
    ep('s1e1', 1, 1, 'complete'),
    ep('x', null, null, null),
    ep('s1b', 1, null, 'processing', 'Bonus'),
    ep('s1a', 1, null, 'processing', 'Aside'),
  ]);
  assert.deepEqual(seasons.map((s) => s.label), ['season 1', 'season 2', 'specials', 'no season']);
  assert.deepEqual(seasons[0].episodes.map((e) => e.id), ['s1e1', 's1e2', 's1a', 's1b']);
  assert.deepEqual(seasons[0].states, { failed: 1, complete: 1, processing: 2 });
  assert.deepEqual(seasonFacts(seasons[0]), [
    { name: 'episodes', value: '4' },
    { name: 'done', value: '1' },
    { name: 'failed', value: '1' },
    { name: 'in progress', value: '2' },
    { name: 'other', value: '0' },
  ]);
  // none failed, none done, one unknown: "0", not left out
  assert.deepEqual(seasonFacts(seasons[3]), [
    { name: 'episodes', value: '1' },
    { name: 'done', value: '0' },
    { name: 'failed', value: '0' },
    { name: 'in progress', value: '0' },
    { name: 'other', value: '1' },
  ]);
  assert.equal(episodeState(ep('a', 1, 1, null)), 'unknown');
  // a failure in part is a failure
  assert.equal(seasonFacts(seasonsOf([ep('a', 1, 1, 'partial_failure'), ep('b', 1, 2, 'not_applicable')])[0])[2].value, '1');
  assert.deepEqual(seasonsOf([]), []);
});

test('a season’s done, failed, in progress and other add up to its episodes, each episode in exactly one', () => {
  const states = ['complete', 'failed', 'partial_failure', 'processing', 'queued', 'pending', 'not_applicable', null, 'complete', 'complete', 'half_done'];
  // every prefix of the mix, so no state can fall out of the four or be counted twice
  for (let n = 1; n <= states.length; n++) {
    const season = seasonsOf(states.slice(0, n).map((st, i) => ep(`e${i}`, 1, i + 1, st)))[0];
    const [episodes, done, failed, running, other] = seasonFacts(season).map((f) => Number(f.value));
    assert.equal(episodes, n);
    assert.equal(done + failed + running + other, episodes, states.slice(0, n).join());
  }
  const all = seasonsOf(states.map((st, i) => ep(`e${i}`, 1, i + 1, st)))[0];
  assert.deepEqual(seasonFacts(all).map((f) => f.name), ['episodes', 'done', 'failed', 'in progress', 'other']);
  // done: 3 complete; failed: failed and partial failure; in progress: processing, queued, pending;
  // other: not applicable, unknown and a state the console doesn't name
  assert.deepEqual(seasonFacts(all).map((f) => f.value), ['11', '3', '2', '3', '3']);
  // a not applicable episode is not in progress: nothing is under way for it
  const na = seasonsOf([ep('a', 1, 1, 'not_applicable'), ep('b', 1, 2, 'not_applicable')])[0];
  assert.deepEqual(seasonFacts(na).map((f) => f.value), ['2', '0', '0', '0', '2']);
  const waiting = seasonsOf([ep('a', 1, 1, 'pending'), ep('b', 1, 2, 'queued'), ep('c', 1, 3, 'processing')])[0];
  assert.deepEqual(seasonFacts(waiting).map((f) => f.value), ['3', '0', '0', '3', '0']);
  // a season of a thousand and more writes its counts as the language does
  const big = seasonsOf(Array.from({ length: 1200 }, (_, i) => ep(`e${i}`, 1, i + 1, 'complete')))[0];
  assert.deepEqual(seasonFacts(big).map((f) => f.value), ['1,200', '1,200', '0', '0', '0']);
});

test('a retry of every failed step: sent, sent in part, or none; the counts as facts, a zero as 0', () => {
  assert.equal(retryAllOutcome({ retried: 9, notSent: 0 }), 'sent');
  assert.equal(retryAllOutcome({ retried: 7, notSent: 2 }), 'partly');
  // one step not sent is still in part, not all sent
  assert.equal(retryAllOutcome({ retried: 8, notSent: 1 }), 'partly');
  assert.equal(retryAllOutcome({ retried: 0, notSent: 9 }), 'none');
  assert.equal(retryAllOutcome({ retried: 0, notSent: 0 }), 'none');
  assert.deepEqual(retryAllFacts({ retried: 7, notSent: 2 }), [
    { name: 'retried', value: '7' },
    { name: 'not sent', value: '2' },
  ]);
  assert.deepEqual(retryAllFacts({ retried: 1200, notSent: 0 }), [
    { name: 'retried', value: '1,200' },
    { name: 'not sent', value: '0' },
  ]);
});

test('a retry of every failed step sent in part carries the server’s words as the fact details, only where there are some', () => {
  assert.deepEqual(retryAllFacts({ retried: 7, notSent: 2, message: 'their workers are not reachable' }), [
    { name: 'retried', value: '7' },
    { name: 'not sent', value: '2' },
    { name: 'details', value: 'their workers are not reachable' },
  ]);
  for (const message of ['', '  ', null, undefined]) {
    assert.deepEqual(retryAllFacts({ retried: 7, notSent: 2, message }).map((f) => f.name), ['retried', 'not sent'], String(message));
  }
});

test('the answer of a retry of every failed step: none sent is a failure with the reason, some sent is done in part, all sent a toast', () => {
  // none sent: not done, the server's words under details (a dash where it said none)
  assert.deepEqual(retryAllAnswer({ retried: 0, notSent: 9, message: 'the transcoder is not reachable' }), {
    done: false,
    text: '',
    details: 'the transcoder is not reachable',
  });
  assert.equal(retryAllAnswer({ retried: 0, notSent: 9, message: '' }).details, null);
  assert.equal(retryAllAnswer({ retried: 0, notSent: 0 }).done, false);
  // some sent: done, no toast, the warning with the counts and the reason
  assert.deepEqual(retryAllAnswer({ retried: 7, notSent: 2, message: 'two workers are not reachable' }), {
    done: true,
    text: '',
    partly: {
      text: 'retry partly sent',
      facts: [
        { name: 'retried', value: '7' },
        { name: 'not sent', value: '2' },
        { name: 'details', value: 'two workers are not reachable' },
      ],
    },
  });
  // one step not sent of eight is still in part, never all sent
  assert.ok(retryAllAnswer({ retried: 8, notSent: 1 }).partly);
  // every step sent: a toast
  assert.deepEqual(retryAllAnswer({ retried: 9, notSent: 0, message: 'all sent' }), { done: true, text: 'retried' });
});

test('the retry-all dialog says its facts, the step only where the view is narrowed to one; a running step is left alone', () => {
  assert.deepEqual(retryAllDialogFacts(9, null), [
    { name: 'failed steps', value: '9' },
    { name: 'running steps', value: 'left alone' },
  ]);
  assert.deepEqual(retryAllDialogFacts(1234, 'transcode'), [
    { name: 'step', value: 'transcode' },
    { name: 'failed steps', value: '1,234' },
    { name: 'running steps', value: 'left alone' },
  ]);
});

test('a series’ facts: its episodes and its seasons', () => {
  assert.deepEqual(seriesFacts(8, 2), [
    { name: 'episodes', value: '8' },
    { name: 'seasons', value: '2' },
  ]);
  assert.deepEqual(seriesFacts(0, 0).map((f) => f.value), ['0', '0']);
});

test('a view of catalog admin, linked from either app', () => {
  assert.equal(adminViewHref('/katalog/', 'scans'), '/katalog-manage/scans');
  assert.equal(adminViewHref('/katalog-manage', 'scans'), '/katalog-manage/scans');
});
