import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterGiveBack, changes, formOf, notNumbers, refusedField, sourceWord, valueOf, type FieldsItem, type Form } from './fields.ts';

const item: FieldsItem = {
  title: 'Vellmar Station',
  sortTitle: 'vellmar station',
  originalTitle: null,
  year: 2019,
  tagline: 'One\r\nline.',
  description: 'First.\r\nSecond.',
  genres: [{ name: 'drama' }, { name: 'mystery' }],
  tags: [],
  ageRating: { minAge: 12, minAgeOverride: null },
  fieldSources: { title: 'ENRICHMENT', minAge: 'ENRICHMENT' },
};
const was = formOf(item);
const now = (over: Partial<Form>): Form => ({ ...was, ...over });

test('nothing typed, or typed back the same, is no change', () => {
  assert.deepEqual(changes(was, was), {});
  // blanks around a text, line ends, a list's commas and a number's leading zero
  assert.deepEqual(changes(was, now({ title: ' Vellmar Station ', description: 'First.\nSecond.', genres: 'drama,mystery, ', year: '02019' })), {});
});

test('the set holds the changed fields alone, each as its type', () => {
  assert.deepEqual(changes(was, now({ title: ' Galdmere ', year: '2021' })), { title: 'Galdmere', year: 2021 });
  assert.deepEqual(changes(was, now({ genres: 'drama, western, drama', tags: 'a, b' })), { genres: ['drama', 'western'], tags: ['a', 'b'] });
});

test('a field emptied is sent as null, whatever its kind; one left as it is has no key', () => {
  const set = changes(was, now({ tagline: '', year: ' ', genres: ' , ', minAge: '' }));
  assert.deepEqual(set, { year: null, tagline: null, genres: null, minAge: null });
  assert.deepEqual(Object.keys(set), ['year', 'tagline', 'genres', 'minAge']);
});

test('the minimum age is the admin’s where it is by hand, else the certification’s', () => {
  const by = (over: FieldsItem['ageRating'], source: 'MANUAL' | 'ENRICHMENT') => valueOf({ ...item, ageRating: over, fieldSources: { minAge: source } }, 'minAge');
  assert.equal(by({ minAge: 12, minAgeOverride: 16 }, 'MANUAL'), '16');
  assert.equal(by({ minAge: 12, minAgeOverride: 0 }, 'MANUAL'), '0');
  // emptied by hand: the field is empty, though the certification's age counts
  assert.equal(by({ minAge: 12, minAgeOverride: null }, 'MANUAL'), '');
  assert.equal(by({ minAge: 12, minAgeOverride: null }, 'ENRICHMENT'), '12');
});

test('a number that is none is named, never sent as empty', () => {
  assert.deepEqual(notNumbers(was), []);
  assert.deepEqual(notNumbers(now({ year: '20x9', minAge: '-1' })), ['year', 'minAge']);
  assert.deepEqual(notNumbers(now({ year: '', minAge: ' 6 ' })), []);
});

test('a field given back takes the answer, as does every untouched one; what was typed elsewhere stays', () => {
  const answered = now({ title: 'From Enrichment', sortTitle: 'from enrichment', tagline: 'Another admin’s.' });
  const next = afterGiveBack(now({ title: 'typed', tagline: 'my own' }), was, answered, 'title');
  assert.equal(next.title, 'From Enrichment');
  assert.equal(next.sortTitle, 'from enrichment');
  assert.equal(next.tagline, 'my own');
});

test('a source is a word; none for no source, and no raw name for one the console does not know', () => {
  assert.deepEqual(['MANUAL', 'FILES', 'ENRICHMENT', 'FILE_NAME', null, 'SOMETHING_NEW'].map(sourceWord), ['by hand', 'files', 'enrichment', 'file name', null, 'unknown']);
});

test('an ITEM_FIELD refusal names its field; any other failure none', () => {
  const refused = (code: string, field?: string) => ({ errors: [{ message: 'Use a year from 1888 to 2100.', extensions: { code, field } }] });
  assert.deepEqual(refusedField(refused('ITEM_FIELD', 'YEAR')), { key: 'year', message: 'Use a year from 1888 to 2100.' });
  assert.equal(refusedField(refused('ITEM_FIELD', 'NOTHING')), null);
  assert.equal(refusedField(refused('CATALOG_BUSY', 'YEAR')), null);
  assert.equal(refusedField(new Error('katalog-manager 502')), null);
});
