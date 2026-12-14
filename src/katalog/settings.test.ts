import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askFirst, isSecretKey, secretStatus, settingActions, settingFor } from './settings.ts';

test('the API keys katalog-manager reads are secrets, and a key that names one, spaces around it aside', () => {
  for (const key of ['tmdb.api_key', 'omdb.api_key', 'fanart.api_key', 'fanart.client_key', ' tmdb.api_key ', ' license.key ', 'signing_key\n']) {
    assert.equal(isSecretKey(key), true, key);
  }
});

test('a key that names a credential is a secret, as katalog-manager takes it', () => {
  for (const key of ['TMDB_API_KEY', 'subtitles.apikey', 'webhooks.api-key', 'smtp.password', 'db.passwd',
    'oauth.client_secret', 'Secret', 'trailers.token', 'registry.credentials', 'license.key', 'signing_key', 'key']) {
    assert.equal(isSecretKey(key), true, key);
  }
});

test('any other key keeps its value', () => {
  for (const key of ['validate.small_file_threshold_mb', 'packager.languages', 'scanner.roots', 'monkey.count',
    'keyboard.layout', 'keys.sorted', '']) {
    assert.equal(isSecretKey(key), false, key);
  }
});

test('a secret is set or not set, and one never stored is not set', () => {
  assert.equal(secretStatus({ isSet: true }), 'set');
  assert.equal(secretStatus({ isSet: false }), 'not set');
  assert.equal(secretStatus(null), 'not set');
  assert.equal(secretStatus(undefined), 'not set');
});

test('a setting is found by its key', () => {
  const settings = [
    { key: 'tmdb.api_key', id: 'a' },
    { key: 'omdb.api_key', id: 'b' },
    { key: 'tmdb.api_key', id: 'c' },
  ];
  assert.equal(settingFor(settings, 'tmdb.api_key')?.id, 'a');
  assert.equal(settingFor(settings, 'omdb.api_key')?.id, 'b');
  assert.equal(settingFor(settings, 'fanart.api_key'), null);
});

test('a setting’s row has its actions in one menu: a secret is set, and cleared once set; another edited or deleted', () => {
  const ids = (s: { isSecret: boolean; isSet: boolean }) => settingActions(s).map((a) => `${a.id}${a.danger ? '!' : ''}`);
  assert.deepEqual(ids({ isSecret: true, isSet: false }), ['set']);
  assert.deepEqual(ids({ isSecret: true, isSet: true }), ['set', 'clear!']);
  assert.deepEqual(ids({ isSecret: false, isSet: true }), ['edit', 'delete!']);
});

test('deleting and clearing a setting ask first, in the dialog’s words', () => {
  assert.deepEqual(askFirst('delete', 'scan.root'), { title: 'delete setting', body: 'delete setting “scan.root”?', confirm: 'delete' });
  assert.equal(askFirst('clear', 'tmdb.api_key').confirm, 'clear');
  assert.match(askFirst('clear', 'tmdb.api_key').body, /tmdb\.api_key/);
});
