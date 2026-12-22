// Pure helpers for deleting a title: no React, no DOM, so `npm test` runs
// them under node as they are.
import { fmtCount } from './numbers.ts';
import { DELETED_FACTS } from './words.ts';

/** What a delete removes from disk besides the catalog entry. Both start
 *  unticked: removing the media files is irreversible. */
export interface DeleteFiles {
  files: boolean; // the media file(s)
  packages: boolean; // the packaged (HLS) files
}

/** True when the delete removes anything from disk: then the admin confirms
 *  it by typing the title. */
export function deletesFromDisk(d: DeleteFiles): boolean {
  return d.files || d.packages;
}

/** True when what was typed is the title (surrounding spaces aside). */
export function confirmsTitle(typed: string, title: string): boolean {
  return title.trim() !== '' && typed.trim() === title.trim();
}

/** What katalog-manager's deleteItem answers. */
export interface DeleteResult {
  deleted: boolean;
  itemsRemoved: number;
  filesRemoved: number;
  packagesRemoved: number;
  errors: string[];
  /** the titles whose package, the only copy, was deleted; none where the
   *  server is not asked for them */
  onlyCopies?: string[];
}

/** What the list says after a delete: the title, what went, and the errors
 *  the delete met, which stay until dismissed. */
export interface DeletionNotice {
  title: string;
  summary: string;
  errors: string[];
}

function count(n: number, one: string, many: string): string {
  return `${fmtCount(n)} ${n === 1 ? one : many}`;
}

/** What a delete counts: the catalog's items always, the media files and the
 *  packages where they were asked for. The one list both the list's notice
 *  and a delete's facts are made from. */
interface Counted {
  kind: 'items' | 'files' | 'packages';
  n: number;
  one: string;
  many: string;
  from: string;
}
function counted(asked: DeleteFiles, r: DeleteResult): Counted[] {
  const parts: Counted[] = [{ kind: 'items', n: r.itemsRemoved, one: 'item', many: 'items', from: 'the catalog' }];
  if (asked.files) parts.push({ kind: 'files', n: r.filesRemoved, one: 'media file', many: 'media files', from: 'disk' });
  if (asked.packages) parts.push({ kind: 'packages', n: r.packagesRemoved, one: 'package', many: 'packages', from: 'disk' });
  return parts;
}

/** The removed counts of what was asked, each a name and its value. */
export function deletionCounts(asked: DeleteFiles, r: DeleteResult): { name: string; value: string }[] {
  return counted(asked, r).map((p) => ({ name: DELETED_FACTS[p.kind], value: fmtCount(p.n) }));
}

/** The same outcome as the list shows after a delete, as facts, for where the
 *  admin is not on the list: the title as data, the removed counts (or that
 *  the files were left), and the errors the delete met. */
export function deletionFacts(title: string, asked: DeleteFiles, r: DeleteResult): { name: string; value: string }[] {
  const facts = [{ name: DELETED_FACTS.title as string, value: title }, ...deletionCounts(asked, r)];
  if (!deletesFromDisk(asked)) facts.push({ name: DELETED_FACTS.left, value: DELETED_FACTS.leftValue });
  for (const e of r.errors ?? []) facts.push({ name: DELETED_FACTS.error, value: e });
  return facts;
}

/** The notice of a delete of title, with what was asked of it. */
export function deletionNotice(title: string, asked: DeleteFiles, r: DeleteResult): DeletionNotice {
  const removed = counted(asked, r).map((p) => `${count(p.n, p.one, p.many)} from ${p.from}`);
  let summary = `removed ${removed.join(', ')}`;
  if (!deletesFromDisk(asked)) summary += '; its files are left on disk, and the next scan imports them again';
  return { title, summary, errors: r.errors ?? [] };
}

/** The notice the item page hands the list in the router state; null for
 *  any other state. */
export function noticeFrom(state: unknown): DeletionNotice | null {
  if (!state || typeof state !== 'object') return null;
  const n = (state as { deleted?: unknown }).deleted;
  if (!n || typeof n !== 'object') return null;
  const { title, summary, errors } = n as { title?: unknown; summary?: unknown; errors?: unknown };
  if (typeof title !== 'string' || typeof summary !== 'string' || !Array.isArray(errors)) return null;
  return { title, summary, errors: errors.filter((e): e is string => typeof e === 'string') };
}
