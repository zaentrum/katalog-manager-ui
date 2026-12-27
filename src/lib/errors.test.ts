import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHOWN_ERRORS, errorText } from './errors.ts';
import { withoutFields } from '../katalog/fields.ts';
import { notCheckedHere } from '../katalog/compliance.ts';

test('a field that failed for every item of a page reads once', () => {
  const message = 'the sizes of the page could not be read: the catalog is down';
  // one error an item and field, as katalog-manager answers 200 items of 3 fields
  assert.equal(errorText(Array.from({ length: 600 }, () => message)), message);
});

test('a request shows its first messages, each once, and how many more there are', () => {
  assert.equal(SHOWN_ERRORS, 3);
  assert.equal(errorText(['one']), 'one');
  assert.equal(errorText(['one', 'two', 'one', 'three']), 'one; two; three');
  assert.equal(errorText(['one', 'two', 'three', 'four', 'two', 'five']), 'one; two; three; and 2 more');
  assert.equal(errorText([]), '');
});

test('what an older katalog-manager answers still reads as such in the first messages', () => {
  // the title asking for its fields' sources: fields it doesn't know
  const title = errorText([
    'Cannot query field "sortTitle" on type "Item".',
    'Cannot query field "originalTitle" on type "Item".',
    'Cannot query field "fieldSources" on type "Item".',
    'Cannot query field "minAge" on type "AgeRating".',
  ]);
  assert.match(title, /; and 1 more$/);
  assert.equal(withoutFields(title), true);
  // the rules tab asking for the report
  const rules = errorText([
    'Unknown type "ComplianceKind".',
    'Unknown type "ComplianceRule".',
    'Cannot query field "libraryCompliance" on type "Query".',
  ]);
  assert.equal(notCheckedHere(rules), true);
});
