// A series' page and an episode's (sections A series' page and An episode's
// page): the seasons with their episodes and their numbers, which season is
// open at first, and the words of a place. Pure, so npm test runs it under
// node.
import type { CatalogStatus } from './catalogStatus.ts';
import { fmtCount } from './numbers.ts';
import { episodeLabel } from './people.ts';
import { fmtDay } from './status.ts';
import { MISSING_WORDS as M, SERIES_WORDS as W, UNKNOWN_STATUS } from './words.ts';

/** The most katalog-manager answers at once. */
export const EPISODE_PAGE = 200;

export const EPISODES_Q = `query SeriesEpisodes($id: ID!, $offset: Int) {
  episodes(seriesId: $id, limit: ${EPISODE_PAGE}, offset: $offset) {
    id title seasonNumber episodeNumber runtimeMin backdropUrl catalogStatus ready fileGone
  }
}`;

export interface Episode {
  id: string;
  title: string;
  seasonNumber: number | null;
  episodeNumber: number | null;
  runtimeMin: number | null;
  backdropUrl: string | null;
  catalogStatus: CatalogStatus | null;
  ready: boolean | null;
  fileGone: boolean | null;
}

/** An episode the series' list has and the library lacks: missing where its
 *  day has passed (aired), else not aired. */
export interface AbsentEpisode {
  seasonNumber: number;
  episodeNumber: number;
  title: string | null;
  airDate: string | null;
  aired: boolean;
}

/** What a series' page asks of its episode list (section Missing episodes):
 *  its state, the day it was last read, the episodes that aren't there and
 *  those there that the list doesn't have. */
export interface EpisodeList {
  state: string;
  readAt: string | null;
  absent: AbsentEpisode[];
  unlisted: string[];
}

/** The fact "episode list": the day the list was last read, or why there is
 *  no number. */
export function episodeListText(list: Pick<EpisodeList, 'state' | 'readAt'>): string {
  switch (list.state) {
    case 'READ':
      return fmtDay(list.readAt);
    case 'NOT_MATCHED':
      return M.notMatched;
    case 'MATCHED_TWICE':
      return M.matchedTwice;
    case 'NOT_READ':
      return M.notRead;
    case 'NO_LIST':
      return M.noList;
    case 'NUMBERS_DIFFER':
      return M.numbersDiffer;
    default:
      return UNKNOWN_STATUS;
  }
}

/** A row of a season: an episode that is there, or one that isn't. */
export type SeasonRow = { episode: Episode; absent: null } | { episode: null; absent: AbsentEpisode };

export interface Season {
  /** the season's name in the address: its number, "0" for the specials, or
   *  "none" */
  key: string;
  number: number | null;
  label: string;
  episodes: Episode[];
  /** those the series' list has here and the library lacks */
  absent: AbsentEpisode[];
  ready: number;
  failed: number;
  gone: number;
}

/** Every episode of a series, read a page at a time, each once: an episode
 *  added between two pages moves another onto the next one, so it comes twice.
 *  Where what was read is not as many as the series has (total), all of it is
 *  read once more. */
export async function readEpisodes(page: (offset: number) => Promise<Episode[]>, total: number | null): Promise<Episode[]> {
  const all = async () => {
    const by = new Map<string, Episode>();
    for (let offset = 0; ; offset += EPISODE_PAGE) {
      const rows = await page(offset);
      for (const e of rows) by.set(e.id, e);
      if (rows.length < EPISODE_PAGE) return [...by.values()];
    }
  };
  const read = await all();
  return total === null || read.length === total ? read : all();
}

/** The season of a number, as the address names it. */
export function seasonKey(number: number | null | undefined): string {
  return number == null ? 'none' : String(number);
}

export function seasonLabel(number: number | null | undefined): string {
  return number == null ? W.noSeason : number === 0 ? W.specials : W.season(number);
}

const LAST = Number.MAX_SAFE_INTEGER;

/** The seasons in the order they are listed: the numbered ones, then the
 *  episodes without a season, the specials last; each season's episodes by
 *  number, those without one last. A season only the series' list has
 *  (absent) stands among them. */
export function seasonsOf(episodes: readonly Episode[], absent: readonly AbsentEpisode[] = []): Season[] {
  const by = new Map<string, Season>();
  const of = (number: number | null) => {
    const key = seasonKey(number);
    let s = by.get(key);
    if (!s) {
      s = { key, number, label: seasonLabel(number), episodes: [], absent: [], ready: 0, failed: 0, gone: 0 };
      by.set(key, s);
    }
    return s;
  };
  for (const e of episodes) {
    const s = of(e.seasonNumber);
    s.episodes.push(e);
    if (e.ready) s.ready++;
    if (e.catalogStatus === 'FAILED' || e.catalogStatus === 'PARTLY_FAILED') s.failed++;
    if (e.fileGone) s.gone++;
  }
  // one that has arrived since the list was asked stands once, as there
  const there = new Set(episodes.map((e) => `${e.seasonNumber}:${e.episodeNumber}`));
  for (const a of absent) if (!there.has(`${a.seasonNumber}:${a.episodeNumber}`)) of(a.seasonNumber).absent.push(a);
  const rank = (s: Season) => (s.number === 0 ? LAST : s.number == null ? LAST - 1 : s.number);
  const seasons = [...by.values()].sort((a, b) => rank(a) - rank(b));
  for (const s of seasons) {
    s.episodes.sort((a, b) => (a.episodeNumber ?? LAST) - (b.episodeNumber ?? LAST) || a.title.localeCompare(b.title));
  }
  return seasons;
}

/** A season's rows by number, those there and those not. */
export function rowsOf(s: Season): SeasonRow[] {
  const rows: SeasonRow[] = [
    ...s.episodes.map((episode) => ({ episode, absent: null })),
    ...s.absent.map((absent) => ({ episode: null, absent })),
  ];
  const at = (r: SeasonRow) => (r.episode ? (r.episode.episodeNumber ?? LAST) : r.absent.episodeNumber);
  // a stable sort: the episodes keep their order among themselves
  return rows.sort((a, b) => at(a) - at(b));
}

/** How many episode numbers these carry, each once. */
function numbers(of: readonly { episodeNumber: number | null }[]): number {
  return new Set(of.flatMap((e) => (e.episodeNumber == null ? [] : [e.episodeNumber]))).size;
}

/** A season's facts, each a name and its value. "8 of 10" where it lacks
 *  some: the numbers there, of those there and those missing, each number
 *  once as the server counts them (two items of one episode are one);
 *  episodes not aired are in neither. Where it lacks none, its items. A
 *  season the library has nothing of has the one fact. */
export function seasonFacts(s: Season): (readonly [string, string])[] {
  const there = s.episodes.length;
  const missing = numbers(s.absent.filter((a) => a.aired));
  const held = numbers(s.episodes);
  const count = missing ? M.of(fmtCount(held), fmtCount(held + missing)) : fmtCount(there);
  if (!there) return [[W.episodes, missing ? count : M.notAired]];
  return [
    [W.episodes, count],
    [W.ready, fmtCount(s.ready)],
    [W.failed, fmtCount(s.failed)],
    [W.filesGone, fmtCount(s.gone)],
  ];
}

/** The one season open at first: the one the address names; else the first with
 *  an episode that failed, in part or whole, or whose file is gone; else the
 *  newest, the highest season number with an episode there; else the first. */
export function openAtFirst(seasons: readonly Season[], named: string | null): string | null {
  if (named !== null && seasons.some((s) => s.key === named)) return named;
  const wrong = seasons.find((s) => s.failed > 0 || s.gone > 0);
  if (wrong) return wrong.key;
  const numbered = seasons.filter((s) => s.number != null && s.number >= 1 && s.episodes.length > 0);
  return (numbered[numbered.length - 1] ?? seasons[0])?.key ?? null;
}

/** An episode's place beside its own: what a button before or after it is
 *  named by; null where the place has no numbers. */
export function placeName(e: { seasonNumber: number | null; episodeNumber: number | null }): string | null {
  return e.seasonNumber == null || e.episodeNumber == null ? null : episodeLabel(e.seasonNumber, e.episodeNumber);
}
