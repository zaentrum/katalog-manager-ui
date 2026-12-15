import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canReencode, reencodeDialogFacts, reencodeFacts, reencodeOutcome, reencodeStarted, type ReencodeResult } from './reencode.ts';

test('a movie, an episode and a series are encoded again, nothing else', () => {
  for (const type of ['movie', 'episode', 'series']) assert.equal(canReencode(type), true, type);
  for (const type of ['album', 'track', 'season', 'person', '']) assert.equal(canReencode(type), false, type);
});

test('the confirm is facts: the title, what it encodes, what plays meanwhile, what viewers do, what is left alone', () => {
  assert.deepEqual(reencodeDialogFacts('movie', 'Sintel'), [
    { name: 'title', value: 'Sintel' },
    { name: 'encodes', value: 'the title' },
    { name: 'settings', value: 'current' },
    { name: 'plays meanwhile', value: 'current package' },
    { name: 'when packaging starts', value: 'on-demand transcoding' },
    { name: 'on-demand transcoding', value: 'until the new package is complete' },
    { name: 'viewers', value: 'start again' },
    { name: 'running transcode or package', value: 'left alone' },
  ]);
  assert.deepEqual(reencodeDialogFacts('episode', 'Pilot'), reencodeDialogFacts('movie', 'Pilot').map((f) => (f.name === 'title' ? { ...f, value: 'Pilot' } : f)));
  // a series encodes each episode with a file; the title is data and stays as it is
  const series = reencodeDialogFacts('series', 'Pioneer One');
  assert.deepEqual(series[0], { name: 'title', value: 'Pioneer One' });
  assert.deepEqual(series[1], { name: 'encodes', value: 'each episode with a file' });
  // no fact is a sentence
  for (const f of series.slice(1)) assert.ok(!/[.;,—]/.test(f.value), f.value);
});

const result = (r: Partial<ReencodeResult>): ReencodeResult => ({
  itemId: 'm1',
  titles: 1,
  reencoded: 0,
  busy: 0,
  notSent: 0,
  message: 'encoding it again',
  ...r,
});

test('a re-encode that started a title closes its dialog; one that started none keeps it open', () => {
  assert.equal(reencodeStarted(result({ reencoded: 1 })), true);
  assert.equal(reencodeStarted(result({ titles: 20, reencoded: 18, busy: 2 })), true);
  assert.equal(reencodeStarted(result({ busy: 1 })), false);
  assert.equal(reencodeStarted(result({ notSent: 1 })), false);
  assert.equal(reencodeStarted(result({ titles: 0 })), false);
});


test('a re-encode is started, partly started or not started; the counts are names and values, a zero as 0', () => {
  assert.equal(reencodeOutcome(result({ titles: 4, reencoded: 4 })), 'started');
  assert.equal(reencodeOutcome(result({ titles: 4, reencoded: 3, busy: 1 })), 'partly');
  assert.equal(reencodeOutcome(result({ titles: 4, reencoded: 3, notSent: 1 })), 'partly');
  assert.equal(reencodeOutcome(result({ titles: 4, busy: 4 })), 'none');
  assert.equal(reencodeOutcome(result({ titles: 0 })), 'none');
  assert.deepEqual(reencodeFacts(result({ titles: 4, reencoded: 3, busy: 1, message: '' })), [
    { name: 'started', value: '3' },
    { name: 'busy', value: '1' },
    { name: 'not sent', value: '0' },
  ]);
  // a series re-encode counts its episodes: each as the page's language writes it
  assert.deepEqual(reencodeFacts(result({ titles: 2500, reencoded: 1200, busy: 1000, notSent: 300, message: '' }), 'de'), [
    { name: 'started', value: '1.200' },
    { name: 'busy', value: '1.000' },
    { name: 'not sent', value: '300' },
  ]);
});

test('a re-encode started in part carries the server’s words as the fact details, only where there are some', () => {
  const partly = result({ titles: 4, reencoded: 3, notSent: 1, message: 'one event could not be sent' });
  assert.deepEqual(reencodeFacts(partly), [
    { name: 'started', value: '3' },
    { name: 'busy', value: '0' },
    { name: 'not sent', value: '1' },
    { name: 'details', value: 'one event could not be sent' },
  ]);
  for (const message of ['', '   ']) {
    assert.deepEqual(reencodeFacts({ ...partly, message }).map((f) => f.name), ['started', 'busy', 'not sent'], JSON.stringify(message));
  }
});
