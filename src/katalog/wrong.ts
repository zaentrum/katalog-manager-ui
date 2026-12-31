// The choice wrong of the dialog match by hand (K.C51): which choices a title
// has, which one stands as the dialog opens, and what each sends. Pure, so npm
// test runs it under node.

export type Wrong = 'match' | 'series' | 'file' | 'part' | 'nothing';

/** What of a title the choices are worked out from. */
export interface WrongItem {
  type: string;
  match: string | null;
  assets: { kind: string | null }[];
  // an episode whose file is another one's (a file of two episodes)
  coveredBy?: { id: string } | null;
  // an episode's numbers
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  matchCheck: { answer: { answer: 'RIGHT' | 'PART' } | null } | null;
}

/** Whether the title has a file that could be another one, or a part. */
export function hasFile(item: Pick<WrongItem, 'assets' | 'coveredBy'>): boolean {
  return !!item.coveredBy || item.assets.some((a) => ['primary', 'packaged'].includes(a.kind ?? 'primary'));
}

/** The choices of a title, none where match is the only thing to do: a title
 *  without a match, or one kept by hand. */
export function wrongChoices(item: WrongItem): Wrong[] {
  if (item.match !== 'MATCHED' || !item.matchCheck) return [];
  if (item.type === 'series') return ['match', 'nothing'];
  // of an episode without its numbers the server takes no file as the wrong
  // one and no part (NOT_MATCHED), but the answer that the match is right,
  // else what people reported of it would stay on the list
  if (item.type === 'episode' && (item.seasonNumber == null || item.episodeNumber == null)) return ['series', 'nothing'];
  const own: Wrong[] = hasFile(item) ? ['file', 'part', 'nothing'] : ['nothing'];
  return [item.type === 'episode' ? 'series' : 'match', ...own];
}

/** The choice as the dialog opens: the last answer, else match. An episode has
 *  none: its first choice leaves its own dialog. */
export function firstWrong(item: WrongItem): Wrong | null {
  const choices = wrongChoices(item);
  if (!choices.length) return 'match';
  const answer = item.matchCheck?.answer?.answer;
  if (answer === 'PART' && choices.includes('part')) return 'part';
  if (answer === 'RIGHT' && choices.includes('nothing')) return 'nothing';
  return choices[0] === 'series' ? null : choices[0];
}

/** An admin's answer to a match. */
export const ANSWER = `mutation($id: ID!, $seen: String!, $answer: MatchAnswerKind!) { answerMatch(id: $id, seen: $seen, answer: $answer) { seen } }`;

export const IDENTIFY_FILE = `mutation($id: ID!, $tmdbId: Int, $seen: String) { identify(id: $id, tmdbId: $tmdbId, seen: $seen, fileWrong: true) { status message } }`;

export const REMOVE_FILE = `mutation($id: ID!, $f: Boolean, $p: Boolean, $n: Int, $seen: String) {
  deleteItem(id: $id, deleteFiles: $f, deletePackages: $p, expectedEpisodes: $n, seen: $seen, fileWrong: true) {
    deleted itemsRemoved filesRemoved packagesRemoved errors onlyCopies
  }
}`;

/** The server's lines that name no file or folder: no page shows one. */
export const withoutPaths = (lines: readonly string[]) => lines.filter((line) => !/[\\/]/.test(line));
