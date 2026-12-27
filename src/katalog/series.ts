// A series' page and an episode's (sections A series' page and An episode's
// page): the seasons with their episodes and their numbers, which season is
// open at first, and the words of a place. Pure, so npm test runs it under
// node.
import type { CatalogStatus } from './catalogStatus.ts';
import { episodeLabel } from './people.ts';
import { SERIES_WORDS as W } from './words.ts';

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

export interface Season {
  /** the season's name in the address: its number, "0" for the specials, or
   *  "none" */
  key: string;
  number: number | null;
  label: string;
  episodes: Episode[];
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
 *  number, those without one last. */
export function seasonsOf(episodes: readonly Episode[]): Season[] {
  const by = new Map<string, Season>();
  for (const e of episodes) {
    const key = seasonKey(e.seasonNumber);
    let s = by.get(key);
    if (!s) {
      s = { key, number: e.seasonNumber, label: seasonLabel(e.seasonNumber), episodes: [], ready: 0, failed: 0, gone: 0 };
      by.set(key, s);
    }
    s.episodes.push(e);
    if (e.ready) s.ready++;
    if (e.catalogStatus === 'FAILED' || e.catalogStatus === 'PARTLY_FAILED') s.failed++;
    if (e.fileGone) s.gone++;
  }
  const rank = (s: Season) => (s.number === 0 ? LAST : s.number == null ? LAST - 1 : s.number);
  const seasons = [...by.values()].sort((a, b) => rank(a) - rank(b));
  for (const s of seasons) {
    s.episodes.sort((a, b) => (a.episodeNumber ?? LAST) - (b.episodeNumber ?? LAST) || a.title.localeCompare(b.title));
  }
  return seasons;
}

/** The one season open at first: the one the address names; else the first with
 *  an episode that failed, in part or whole, or whose file is gone; else the
 *  newest, the highest season number; else the first. */
export function openAtFirst(seasons: readonly Season[], named: string | null): string | null {
  if (named !== null && seasons.some((s) => s.key === named)) return named;
  const wrong = seasons.find((s) => s.failed > 0 || s.gone > 0);
  if (wrong) return wrong.key;
  const numbered = seasons.filter((s) => s.number != null && s.number >= 1);
  return (numbered[numbered.length - 1] ?? seasons[0])?.key ?? null;
}

/** An episode's place beside its own: what a button before or after it is
 *  named by; null where the place has no numbers. */
export function placeName(e: { seasonNumber: number | null; episodeNumber: number | null }): string | null {
  return e.seasonNumber == null || e.episodeNumber == null ? null : episodeLabel(e.seasonNumber, e.episodeNumber);
}
