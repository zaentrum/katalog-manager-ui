import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openConsole, standIn } from '../../test/dom.ts';

// The titles list listens for a title deleted from its page while the admin
// was already on the list.

let server: Awaited<ReturnType<typeof standIn>>;
before(async () => {
  server = await standIn();
});
after(() => server.stop());

test('the titles list reads again when a title was deleted elsewhere, and stops listening once it is left', async () => {
  const c = await openConsole('/katalog/', server.answer);
  const reads = () => c.requests(/query Catalog\b/).length;
  const deleted = c.exports.titleDeleted as { fire: () => void };
  const act = c.exports.act as (f: () => unknown) => Promise<void>;
  await c.until(() => c.find('table[aria-label="titles"] tbody tr a'));
  assert.equal(reads(), 1);
  await act(async () => deleted.fire());
  await c.until(() => reads() === 2, 'the list read again');
  await c.close();
  deleted.fire();
  assert.equal(reads(), 2);
});
