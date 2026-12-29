import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFacts, waitOf, waitsOf, type WaitingStep } from './waits.ts';

const step = (details: string | null, status = 'pending', name = 'package'): WaitingStep => ({ step: name, status, details });
const facts = (...steps: WaitingStep[]) => waitFacts(waitsOf(steps)).map((f) => [f.name, f.value]);

test('a subtitle file that can’t be read: what is waited for and the file’s whole name', () => {
  assert.deepEqual(facts(step('waits_for=storage subtitle_file=A Film (2024).de.srt')), [['waits for', 'storage'], ['subtitle file', 'A Film (2024).de.srt']]);
  assert.deepEqual(facts(step('waits_for=permission subtitle_file=a=b c.vtt', 'in_progress', 'takein')), [['waits for', 'permission'], ['subtitle file', 'a=b c.vtt']]);
});

test('the source’s record that can’t be read is named as the record', () => {
  assert.deepEqual(facts(step('waits_for=storage record=item.json')), [['waits for', 'storage'], ['record', 'item.json']]);
});

test('the transcoder waits for the storage, and its technical text is not shown', () => {
  assert.deepEqual(facts(step('waiting=storage why=/srv/x.mkv: Input/output error', 'in_progress', 'transcode')), [['waits for', 'storage']]);
});

test('a step that ended or failed says nothing, whatever its details keep', () => {
  for (const status of ['done', 'failed', 'skipped', 'not_applicable', 'other']) {
    assert.equal(waitOf(step('waits_for=storage subtitle_file=a.srt', status)), null, status);
    assert.equal(waitOf(step('waiting=storage why=x', status)), null, status);
  }
});

test('a text that is no wait says nothing', () => {
  for (const d of [
    null,
    '',
    'skip codec=hevc res=1920x1080 reason=fits',
    'no sibling episodes to fingerprint against',
    'waits_for=moonlight subtitle_file=a.srt',
    'waits_for=storage',
    'waits_for=storage subtitle_file=',
    'waits_for=storage folder=a',
    'note: waits_for=storage subtitle_file=a.srt',
    'waiting=gpu why=busy',
    'note: waiting=storage why=x',
    'failed, but the catalog did not record it (x): the packager’s log says why',
  ]) {
    assert.equal(waitOf(step(d)), null, String(d));
  }
});

test('a title that waits on a storage says room, storage or the volume that is not mounted', () => {
  assert.deepEqual(facts(step('waits_for=no-room', 'pending', 'transcode')), [['waits for', 'room']]);
  assert.deepEqual(facts(step('waits_for=storage-away', 'pending', 'transcode')), [['waits for', 'storage']]);
  assert.deepEqual(facts(step('waits_for=not-mounted:fast', 'pending', 'transcode')), [['waits for', 'fast: not mounted']]);
  // a step that reads the original keeps what it said before after "; "
  assert.deepEqual(facts(step('waits_for=storage-away; the source was replaced', 'pending', 'takein')), [['waits for', 'storage']]);
  assert.deepEqual(facts(step('waits_for=not-mounted:fast-2; a; b', 'pending', 'chapter')), [['waits for', 'fast-2: not mounted']]);
  for (const d of ['waits_for=no-rooms', 'waits_for=no-room x', 'waits_for=not-mounted:', 'waits_for=not-mounted:Fast', 'waits_for=not-mounted:2fast', 'waits_for=not-mounted:' + 'a'.repeat(31), 'note: waits_for=no-room']) {
    assert.equal(waitOf(step(d)), null, d);
  }
  assert.equal(waitOf(step('waits_for=no-room', 'done')), null);
});

test('room, storage and two volumes not mounted are each said; storage once beside a file’s', () => {
  const steps = [step('waits_for=no-room'), step('waits_for=not-mounted:fast'), step('waits_for=not-mounted:archive'), step('waits_for=storage-away'), step('waits_for=not-mounted:fast')];
  assert.deepEqual(facts(...steps), [['waits for', 'room'], ['waits for', 'fast: not mounted'], ['waits for', 'archive: not mounted'], ['waits for', 'storage']]);
  assert.deepEqual(facts(step('waits_for=storage-away'), step('waits_for=storage subtitle_file=a.srt')), [['waits for', 'storage'], ['subtitle file', 'a.srt']]);
});

test('one wait is said once: the same twice, and one without a file beside one that names it', () => {
  const file = step('waits_for=storage subtitle_file=a.srt');
  assert.deepEqual(facts(step('waiting=storage why=x', 'in_progress', 'transcode'), file, { ...file, step: 'takein' }), [['waits for', 'storage'], ['subtitle file', 'a.srt']]);
  assert.deepEqual(facts(step('waiting=storage why=x', 'in_progress', 'transcode'), step('waits_for=permission record=item.json')).length, 3);
});
