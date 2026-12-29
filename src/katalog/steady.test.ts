import assert from 'node:assert/strict';
import { test } from 'node:test';
import { READ_LIMIT_MS, steady } from './steady.ts';

// a server that answers when the test says so
function server() {
  const calls: { signal: AbortSignal; answer: (d: string) => void; fail: (e: Error) => void }[] = [];
  const got: string[] = [];
  const fetch = (signal: AbortSignal) => new Promise<string>((answer, fail) => calls.push({ signal, answer, fail }));
  const on = { data: (d: string) => void got.push(d), error: (m: string) => void got.push(`failed: ${m}`) };
  return { calls, got, fetch, on };
}
const turn = () => new Promise<void>((r) => setImmediate(r));

test('one read is out at a time: the clock asks nothing meanwhile, and a change asks once it has answered', async () => {
  const s = server();
  const read = steady(s.fetch, s.on);
  read.read();
  read.tick();
  read.tick();
  assert.equal(s.calls.length, 1);
  read.read();
  read.read();
  assert.equal(s.calls.length, 1);
  s.calls[0].answer('old');
  await turn();
  assert.deepEqual(s.got, ['old'], 'the answer is taken');
  assert.equal(s.calls.length, 2, 'one more, for the changes');
  s.calls[1].answer('new');
  await turn();
  assert.deepEqual(s.got, ['old', 'new']);
  assert.equal(s.calls.length, 2);
  read.tick();
  assert.equal(s.calls.length, 3);
  read.stop();
});

test('past 30 s without an answer a read has failed and is called off; before that a slow answer is taken', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal(READ_LIMIT_MS, 30_000);
  const s = server();
  const read = steady(s.fetch, s.on);
  read.read();
  t.mock.timers.tick(29_999);
  s.calls[0].answer('slow');
  await turn();
  assert.deepEqual(s.got, ['slow']);
  read.tick();
  t.mock.timers.tick(29_999);
  await turn();
  assert.equal(s.got.length, 1);
  t.mock.timers.tick(1);
  await turn();
  assert.deepEqual(s.got, ['slow', 'failed: no answer: ']);
  assert.equal(s.calls[1].signal.aborted, true);
  // the next one can begin, and what the old one says late is not heard
  read.tick();
  assert.equal(s.calls.length, 3);
  s.calls[1].answer('too late');
  await turn();
  assert.equal(s.got.length, 2);
  read.stop();
});

test('a read called off takes no answer and begins no other', async () => {
  const s = server();
  const read = steady(s.fetch, s.on);
  read.read();
  read.read();
  read.stop();
  assert.equal(s.calls[0].signal.aborted, true);
  s.calls[0].answer('gone');
  await turn();
  assert.deepEqual(s.got, []);
  assert.equal(s.calls.length, 1);
});
