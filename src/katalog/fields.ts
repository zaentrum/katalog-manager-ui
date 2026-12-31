// A title's fields, a source each, written one by one (change K.C6): what the
// title's page shows of them, what the edit dialog holds, and what a save
// sends of it. Pure, so npm test runs it under node.

import { FIELD_WORDS, SOURCE_WORDS, UNKNOWN_STATUS } from './words.ts';

/** The fields, in the order they are shown, each with the name
 *  katalog-manager's ItemField gives it. */
export const FIELDS = [
  { key: 'title', named: 'TITLE', kind: 'text' },
  { key: 'sortTitle', named: 'SORT_TITLE', kind: 'text' },
  { key: 'originalTitle', named: 'ORIGINAL_TITLE', kind: 'text' },
  { key: 'year', named: 'YEAR', kind: 'number' },
  { key: 'tagline', named: 'TAGLINE', kind: 'text' },
  { key: 'description', named: 'DESCRIPTION', kind: 'long' },
  { key: 'genres', named: 'GENRES', kind: 'list' },
  { key: 'tags', named: 'TAGS', kind: 'list' },
  { key: 'minAge', named: 'MIN_AGE', kind: 'number' },
] as const;

export type Field = (typeof FIELDS)[number];
export type FieldKey = Field['key'];
export type Source = 'MANUAL' | 'FILES' | 'ENRICHMENT' | 'FILE_NAME';
export type Sources = Partial<Record<FieldKey, Source | null>>;

/** What a title answers of its fields. */
export interface FieldsItem {
  title: string;
  sortTitle?: string | null;
  originalTitle?: string | null;
  year: number | null;
  tagline: string | null;
  description: string | null;
  genres: { name: string }[];
  tags: string[];
  ageRating?: { minAge: number | null; minAgeOverride: number | null } | null;
  // null or absent: the catalog has no sources
  fieldSources?: Sources | null;
}

/** What a query asks of them, beside the title's own id. */
export const FIELDS_SELECTION = `title sortTitle originalTitle year tagline description genres { name } tags ageRating { minAge minAgeOverride } fieldSources { ${FIELDS.map((f) => f.key).join(' ')} }`;

/** True for a katalog-manager without the fields' sources (graph-gophers'
 *  validation errors): the title is read again without them. */
export function withoutFields(error: string | null | undefined): boolean {
  return !!error && /Cannot query field "(fieldSources|originalTitle)" on type "Item"/.test(error);
}

/** The minimum age of the title as the field has it: the admin's where it is
 *  by hand (none where it was emptied), else the certification's. */
function minAgeOf(item: FieldsItem): number | null {
  if (item.fieldSources?.minAge === 'MANUAL') return item.ageRating?.minAgeOverride ?? null;
  return item.ageRating?.minAge ?? null;
}

/** A field's value as text: a list by commas, a number as it is, "" for none. */
export function valueOf(item: FieldsItem, key: FieldKey): string {
  if (key === 'genres') return item.genres.map((g) => g.name).join(', ');
  if (key === 'tags') return item.tags.join(', ');
  if (key === 'minAge') return String(minAgeOf(item) ?? '');
  return String(item[key] ?? '');
}

export type Form = Record<FieldKey, string>;

/** The dialog's fields as the title has them. */
export function formOf(item: FieldsItem): Form {
  return Object.fromEntries(FIELDS.map((f) => [f.key, valueOf(item, f.key)])) as Form;
}

/** A list field's entries: by commas, without blank and repeated ones. */
export function entries(text: string): string[] {
  return [...new Set(text.split(',').map((e) => e.trim()).filter(Boolean))];
}

const oneText = (s: string) => s.replace(/\r\n?/g, '\n').trim();

/** What a text means to the field: what is equal here is no change. */
function meant(kind: Field['kind'], text: string): string {
  if (kind === 'list') return JSON.stringify(entries(text));
  const t = oneText(text);
  return kind === 'number' && /^\d+$/.test(t) ? String(Number(t)) : t;
}

export function sameValue(key: FieldKey, a: string, b: string): boolean {
  const { kind } = FIELDS.find((f) => f.key === key)!;
  return meant(kind, a) === meant(kind, b);
}

/** The numbers that are no whole number, so that none is sent as empty. */
export function notNumbers(form: Form): FieldKey[] {
  return FIELDS.filter((f) => f.kind === 'number' && !/^\d{0,9}$/.test(form[f.key].trim())).map((f) => f.key);
}

export type FieldsSet = Partial<Record<FieldKey, string | number | string[] | null>>;

/** The set of updateItemFields: the changed fields alone, one emptied as null.
 *  A field that is not changed has no key at all. */
export function changes(was: Form, now: Form): FieldsSet {
  const set: FieldsSet = {};
  for (const f of FIELDS) {
    if (sameValue(f.key, was[f.key], now[f.key])) continue;
    if (f.kind === 'list') {
      const list = entries(now[f.key]);
      set[f.key] = list.length ? list : null;
      continue;
    }
    const text = oneText(now[f.key]);
    set[f.key] = !text ? null : f.kind === 'number' ? Number(text) : text;
  }
  return set;
}

/** The set that describes a title by hand: every field that holds a value,
 *  changed or not, so that each is kept by hand, and the ones emptied. */
export function described(was: Form, now: Form): FieldsSet {
  const empty = Object.fromEntries(FIELDS.map((f) => [f.key, ''])) as Form;
  return { ...changes(was, now), ...changes(empty, now) };
}

/** The dialog after a field was given back: that field and every untouched one
 *  as the answer has them, what was typed elsewhere kept. */
export function afterGiveBack(typed: Form, was: Form, answered: Form, given: FieldKey): Form {
  return Object.fromEntries(
    FIELDS.map(({ key }) => [key, key === given || sameValue(key, typed[key], was[key]) ? answered[key] : typed[key]]),
  ) as Form;
}

/** A source's word; none for a field with no source. */
export function sourceWord(source: string | null | undefined): string | null {
  if (!source) return null;
  return SOURCE_WORDS[source as Source] ?? UNKNOWN_STATUS;
}

export function fieldName(key: FieldKey): string {
  return FIELD_WORDS[key];
}

/** A refusal that names one field (ITEM_FIELD): the field and the answer's
 *  message; null for any other failure. */
export function refusedField(e: unknown): { key: FieldKey; message: string } | null {
  const errors = (e as { errors?: unknown } | null | undefined)?.errors;
  if (!Array.isArray(errors)) return null;
  for (const one of errors as { message?: string; extensions?: { code?: string; field?: string } }[]) {
    if (one.extensions?.code !== 'ITEM_FIELD') continue;
    const field = FIELDS.find((f) => f.named === one.extensions?.field);
    if (field) return { key: field.key, message: one.message ?? '' };
  }
  return null;
}
