// Match by hand: what the dialog reads of a title and of the matches it may be
// given, and what it works out of the answers. Pure, so npm test runs it under
// node.
import { codeOf } from '../lib/errors.ts';
import { MATCH_WORDS as W } from './words.ts';

export type TitleMatch = 'MATCHED' | 'NOT_MATCHED' | 'BY_HAND';

export interface Sign {
  kind: 'LENGTH' | 'YEAR' | 'NAME';
  // the two minutes, or the two years; null of NAME
  file: number | null;
  match: number | null;
}

export interface MatchCheck {
  // says nothing itself: what the dialog saw, sent back with what it does
  seen: string;
  signs: Sign[];
  nameDiffers: boolean;
  fileMinutes: number | null;
  matchMinutes: number | null;
  searchedYear: number | null;
  answer: { answer: 'RIGHT' | 'PART'; at: string } | null;
  // from a katalog-manager that counts who reported the match
  viewers?: number | null;
}

export interface MatchAsset {
  kind: string | null;
  durationMs: number | null;
}

export interface MatchItem {
  id: string;
  type: string;
  title: string;
  year: number | null;
  episodeCount: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  match: TitleMatch | null;
  artwork: { kind: string; url: string }[];
  externalIds: { source: string; externalId: string }[];
  assets: MatchAsset[];
  // null for a title without a match that nobody reported
  matchCheck: MatchCheck | null;
  // of an episode: its number and its series
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  series?: { id: string; title: string } | null;
  // an episode whose file is another one's (a file of two episodes)
  coveredBy?: { id: string } | null;
}

export interface Candidate {
  tmdbId: number;
  title: string;
  originalTitle: string | null;
  year: number | null;
  minutes: number | null;
  posterUrl: string | null;
  // the other titles of the catalog matched to it
  inLibrary: { id: string }[];
}

const CHECK = 'seen signs { kind file match } nameDiffers fileMinutes matchMinutes searchedYear answer { answer at }';

/** The title as the dialog shows it, with what it saw, in one answer. */
export function matchQuery(counted: boolean): string {
  return `query MatchByHand($id: ID!) {
  item(id: $id) {
    id type title year episodeCount posterUrl backdropUrl match
    artwork { kind url }
    externalIds { source externalId }
    assets { kind durationMs }
    seasonNumber episodeNumber series { id title } coveredBy { id }
    matchCheck { ${CHECK}${counted ? ' viewers' : ''} }
  }
}`;
}

/** True where a katalog-manager does not count who reported a match. */
export const noViewers = (error: string) => /Cannot query field "viewers" on type "MatchCheck"/.test(error);

/** Whether the catalog is asked who reported a match: one that refused is not
 *  asked again for as long as the page is loaded. */
export const viewersCounted = { current: true };

/** A read that asks who reported a match, and is made again without where the
 *  catalog does not count them; counted keeps that for the reads after. Each
 *  read goes by what it asked itself: two can be under way at once, and the
 *  first to be refused must not make the other's refusal a failure. */
export async function askCounted<T>(counted: { current: boolean }, ask: (viewers: boolean) => Promise<T>): Promise<T> {
  const viewers = counted.current;
  try {
    return await ask(viewers);
  } catch (e) {
    if (!viewers || !noViewers(e instanceof Error ? e.message : String(e))) throw e;
    counted.current = false;
    return ask(false);
  }
}

/** How a title is matched, asked apart from the title: a katalog-manager
 *  older than the answers refuses it, and the page stays as it was. */
export const MATCH_STATE_QUERY = `query MatchState($id: ID!) { item(id: $id) { match matchCheck { seen } } }`;

export interface MatchState {
  match: TitleMatch | null;
  matchCheck: { seen: string } | null;
}

/** True for the refusal of a katalog-manager without matching by hand. */
export function noMatching(error: string | null | undefined): boolean {
  return !!error && /Cannot query field "(match|matchCheck)" on type "Item"|Cannot query field "seen" on type "MatchCheck"/.test(error);
}

export const CANDIDATES_QUERY = `query MatchCandidates($id: ID!, $title: String, $year: Int) {
  matchCandidates(id: $id, title: $title, year: $year) { tmdbId title originalTitle year minutes posterUrl inLibrary { id } }
}`;

export const IDENTIFY = `mutation($id: ID!, $tmdbId: Int, $seen: String) { identify(id: $id, tmdbId: $tmdbId, seen: $seen) { status message } }`;

/** The mark described by hand, answered with what the title is after it. */
export const DESCRIBE = `mutation($id: ID!, $on: Boolean!, $seen: String) { describeByHand(id: $id, on: $on, seen: $seen) { id match matchCheck { seen } } }`;

/** Which titles are matched by hand: a movie or a series; an episode through
 *  its series. */
export function matchable(type: string, inSeries: boolean): boolean {
  return type === 'movie' || type === 'series' || (type === 'episode' && inSeries);
}

/** "Big Buck Bunny (2008)"; the title alone where no year is known. */
export function titled(title: string, year: number | null): string {
  return year == null ? title : `${title} (${year})`;
}

/** The id of the title's match, null where it has none. */
export function matchId(item: Pick<MatchItem, 'match' | 'externalIds'>): number | null {
  if (item.match !== 'MATCHED') return null;
  const id = Number(item.externalIds.find((x) => x.source === 'tmdb')?.externalId);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** The file's length in whole minutes. A matched movie has what the catalog
 *  says of it; any other title its one original's, else its one package's,
 *  never a sum. */
export function fileMinutes(item: Pick<MatchItem, 'type' | 'matchCheck' | 'assets'>): number | null {
  if (item.type === 'movie' && item.matchCheck) return item.matchCheck.fileMinutes;
  const originals = item.assets.filter((a) => (a.kind ?? 'primary') === 'primary');
  const files = originals.length ? originals : item.assets.filter((a) => a.kind === 'packaged');
  const ms = files.length === 1 ? files[0].durationMs : null;
  return ms ? Math.floor((ms + 30_000) / 60_000) : null;
}

/** The catalog's mark of a picture the analyzer took from the file. */
const FRAME = 'extracted:keyframe';

/** The address of the file's frame, where the title still has it: the match's
 *  pictures take its place. */
export function frameUrl(item: Pick<MatchItem, 'artwork' | 'posterUrl' | 'backdropUrl'>): string | null {
  const kind = item.artwork.find((a) => a.url === FRAME && (a.kind === 'poster' || a.kind === 'backdrop'))?.kind;
  if (!kind) return null;
  return kind === 'poster' ? item.posterUrl : item.backdropUrl;
}

/** The address of the match's poster; null where the title has the file's own
 *  frame in its place. */
export function matchPosterUrl(item: Pick<MatchItem, 'artwork' | 'posterUrl'>): string | null {
  return item.artwork.some((a) => a.kind === 'poster' && a.url === FRAME) ? null : item.posterUrl;
}

/** Whether a match's length is near the file's: within five minutes or a tenth
 *  of the file's length. */
export function lengthFits(match: number | null, file: number | null): boolean {
  if (match == null || file == null) return false;
  const apart = Math.abs(match - file);
  return apart <= 5 || apart * 10 <= file;
}

/** The match chosen as a list comes: its first that the title has not. */
export function firstChoice(rows: readonly Candidate[], current: number | null): number | null {
  return rows.find((c) => c.tmdbId !== current)?.tmdbId ?? null;
}

/** What a search is sent with; a field left empty is null. */
export function searchOf(title: string, year: string): { title: string | null; year: number | null } {
  return { title: title.trim() || null, year: year.trim() ? Number(year.trim()) : null };
}

/** A year as typed: nothing, or up to four figures. */
export const isYear = (year: string) => /^\d{0,4}$/.test(year.trim());

export interface Refusal {
  text: string;
  // what its button does
  action: 'reload' | 'settings' | 'retry' | null;
  state: 'error' | 'warning';
}

/** The banner of a refusal the dialog has words and a button for; null: said
 *  as the console says other failures. */
export function refusalOf(e: unknown): Refusal | null {
  switch (codeOf(e)) {
    case 'MATCH_CHANGED':
      return { text: W.changed, action: 'reload', state: 'warning' };
    case 'NO_KEY':
      return { text: W.keyNotSet, action: 'settings', state: 'warning' };
    case 'ENRICHMENT_UNAVAILABLE':
      return { text: W.notMatched, action: 'retry', state: 'error' };
    default:
      return null;
  }
}
