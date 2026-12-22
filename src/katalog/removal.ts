// What the delete dialog says of a removal: what goes and what stays, from
// katalog-manager's removalPreview, and what its answer says went. No React,
// no DOM, so `npm test` runs it under node.
import { deletionCounts, type DeleteFiles, type DeleteResult } from './deletion.ts';
import { fmtCount } from './numbers.ts';
import { DELETED_FACTS, REMOVAL_WORDS as W } from './words.ts';

/** katalog-manager's removalPreview: what removing the item would take now,
 *  files and packages both asked for. */
export interface RemovalPreview {
  items: number;
  seasons: number;
  episodes: number;
  files: number;
  packages: number;
  /** the titles of which such a package is the only copy */
  onlyCopies: string[];
  /** the titles that stay and lose their file */
  unlinked: string[];
  /** what would stay on disk though asked to go, the first few, then how
   *  many more */
  kept: string[];
  /** why deleteItem, asked with both, would refuse; null when it would not */
  refused: string | null;
}

export const PREVIEW_QUERY = `query RemovalPreview($id: ID!) {
  removalPreview(id: $id) { items seasons episodes files packages onlyCopies unlinked kept refused }
}`;

/** What the dialog knows of what goes. old: katalog-manager has no preview. */
export type Preview =
  | { state: 'loading' }
  | { state: 'ready'; preview: RemovalPreview }
  | { state: 'old'; error: string }
  | { state: 'failed'; error: string };

/** True when katalog-manager does not know the preview (an older one). */
export function notPreviewedHere(error: string): boolean {
  return /Cannot query field "removalPreview" on type "Query"/.test(error);
}

/** What is taken from disk of what is ticked: nothing while what goes is not
 *  known, so nothing leaves the disk unseen. */
export function chosen(ticked: DeleteFiles, p: Preview): DeleteFiles {
  const seen = p.state === 'ready';
  return { files: seen && ticked.files, packages: seen && ticked.packages };
}

/** deleteItem as it is sent. With a preview it names the number of episodes
 *  the dialog showed (expectedEpisodes); without one, which an older
 *  katalog-manager gives, it asks for nothing that server lacks. */
export function deleteMutation(seen: boolean): string {
  return seen
    ? 'mutation($id:ID!,$f:Boolean,$p:Boolean,$n:Int){ deleteItem(id:$id, deleteFiles:$f, deletePackages:$p, expectedEpisodes:$n){ deleted itemsRemoved filesRemoved packagesRemoved errors onlyCopies } }'
    : 'mutation($id:ID!,$f:Boolean,$p:Boolean){ deleteItem(id:$id, deleteFiles:$f, deletePackages:$p){ deleted itemsRemoved filesRemoved packagesRemoved errors } }';
}

/** A series and a season are removed with their episodes. */
export function holdsEpisodes(type: string): boolean {
  return type === 'series' || type === 'season';
}

/** The delete button's words. */
export function deleteLabel(type: string, asked: DeleteFiles): string {
  const what = type === 'series' ? W.series : type === 'season' ? W.season : '';
  return [W.delete, what, asked.files || asked.packages ? W.plusFiles : ''].filter(Boolean).join(' ');
}

export interface RemovalFact {
  name: string;
  /** a value, or titles, one a line */
  value: string | string[];
}

/** What goes and what stays with what is ticked, each a name and its value.
 *  Without a preview only what needs none. before: the episodes the dialog
 *  showed when the send was refused, or stopped. */
export function removalFacts(type: string, p: RemovalPreview | null, asked: DeleteFiles, before: number | null = null): RemovalFact[] {
  const facts: RemovalFact[] = [];
  // a refused preview counted only what it could (nothing of a tree it won't
  // take, no file in a folder that is not there): its zeros say nothing
  const counted = (n: number | undefined) => !p?.refused || (p.items > 0 && n !== 0);
  if (p && type === 'series' && counted(p.seasons)) facts.push({ name: W.seasons, value: fmtCount(p.seasons) });
  if (p && holdsEpisodes(type) && counted(p.episodes)) {
    facts.push({ name: W.episodes, value: fmtCount(p.episodes) });
    if (before !== null && before !== p.episodes) facts.push({ name: W.episodesBefore, value: fmtCount(before) });
  }
  // none of a kind is 0, ticked or not
  const goes = (ticked: boolean, n: number | undefined) => (n === 0 ? '0' : ticked && n !== undefined ? fmtCount(n) : W.kept);
  if (counted(p?.files)) facts.push({ name: W.files, value: goes(asked.files, p?.files) });
  if (counted(p?.packages)) facts.push({ name: W.packages, value: goes(asked.packages, p?.packages) });
  if (p && asked.packages && p.onlyCopies.length) facts.push({ name: W.goneForGood, value: p.onlyCopies });
  if (p && p.unlinked.length) facts.push({ name: W.withoutFile, value: p.unlinked });
  // said only where it is known: the originals stay, and no title has its
  // package alone (of which a scan would find nothing)
  if (p && !asked.files && p.files > 0 && !p.onlyCopies.length) facts.push({ name: W.nextScan, value: W.reimports });
  facts.push({ name: W.undo, value: W.none });
  return facts;
}

/** Whether what a tick takes is no longer what the dialog showed: the
 *  episodes, the files, the packages or the only copies. */
export function changedSince(seen: RemovalPreview, now: RemovalPreview): boolean {
  const only = (p: RemovalPreview) => [...p.onlyCopies].sort().join('\n');
  return seen.episodes !== now.episodes || seen.files !== now.files || seen.packages !== now.packages || only(seen) !== only(now);
}

/** The code of the dialog's own refusal, where it sent nothing as what goes
 *  changed since it was shown, and the failure that carries it. */
export const CHANGED_SINCE = 'WHAT_GOES_CHANGED';
export const notSent = () => Object.assign(new Error(W.changedSince), { errors: [{ extensions: { code: CHANGED_SINCE } }] });

/** The status of the packages box: the titles whose package is their only
 *  copy; in a series or a season with their number. null: none is. */
export function onlyCopyStatus(type: string, p: RemovalPreview): string | null {
  const n = p.onlyCopies.length;
  if (!n) return null;
  if (!holdsEpisodes(type)) return W.onlyCopy;
  return `${W.onlyCopy}: ${fmtCount(n)} ${n === 1 ? W.title : W.titles}`;
}

/** Whether the packages that go can be made again: there are some, each
 *  title's original is there, and it stays. */
export function regenerable(p: RemovalPreview, asked: DeleteFiles): boolean {
  return p.packages > 0 && p.onlyCopies.length === 0 && !asked.files;
}

/** How many things stay on disk: the ones listed, and those the last line
 *  counts ("and 3 more"). */
export function keptCount(kept: readonly string[]): number {
  const more = /^and (\d+) more$/.exec(kept[kept.length - 1] ?? '');
  return more ? kept.length - 1 + Number(more[1]) : kept.length;
}

/** How much a removal that stopped had removed, "4 of 6", from
 *  katalog-manager's words for it; null where they don't say. */
export function removedOf(message: string): string | null {
  const m = /^(?:at least )?(\d+) of (\d+) items were removed/.exec(message);
  return m ? `${fmtCount(Number(m[1]))} of ${fmtCount(Number(m[2]))}` : null;
}

/** What a removal that was done in part says went: the counts of what was
 *  asked, and the titles whose only copy went. */
export function resultFacts(asked: DeleteFiles, r: DeleteResult): RemovalFact[] {
  const facts: RemovalFact[] = deletionCounts(asked, r);
  if (r.onlyCopies?.length) facts.push({ name: DELETED_FACTS.onlyCopies, value: r.onlyCopies });
  return facts;
}
