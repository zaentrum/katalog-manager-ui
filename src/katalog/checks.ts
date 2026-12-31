// Matches to check (K.C51): the titles that may be matched to the wrong movie
// or series, as needs attention lists them: what is read of them, and what a
// row says. Pure, so npm test runs it under node.
import type { Sign } from './match.ts';
import { titled } from './match.ts';
import { fmtCount } from './numbers.ts';
import { episodeLabel } from './people.ts';
import { MATCH_WORDS as W } from './words.ts';

/** How many rows stand at first, and how many each "show more" adds. */
export const CHECKS_STEP = 10;
/** The most katalog-manager answers at once. */
const PAGE_MOST = 200;

export interface CheckItem {
  id: string;
  type: string;
  title: string;
  year: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  series: { id: string; title: string } | null;
}

export interface CheckRow {
  item: CheckItem;
  matchCheck: {
    signs: Sign[];
    // from a katalog-manager that counts who reported a match
    viewers?: number | null;
  };
}

export interface Checks {
  rows: CheckRow[];
  total: number;
}

export function checksQuery(counted: boolean): string {
  return `query MatchChecks($first: Int, $after: String) {
  matchChecks(first: $first, after: $after) {
    rows {
      item { id type title year posterUrl backdropUrl seasonNumber episodeNumber series { id title } }
      matchCheck { signs { kind file match }${counted ? ' viewers' : ''} }
    }
    total nextCursor
  }
}`;
}

/** How many there are, for the number in the side navigation. */
export const CHECKS_COUNT = `query MatchChecksCount { matchChecks(first: 1) { total } }`;

/** True once katalog-manager refused the matches to check: an older one is not
 *  asked again in this page load. */
export const noMatching = { current: false };

/** True for the refusal of a katalog-manager without the matches to check. */
export function noChecks(error: string | null | undefined): boolean {
  return !!error && /Cannot query field "matchChecks" on type "Query"/.test(error);
}

export interface ChecksPage {
  matchChecks: { rows: CheckRow[]; total: number; nextCursor: string | null };
}

/** The first `shown` rows, read a server's page at a time. */
export async function readChecks(shown: number, ask: (vars: { first: number; after: string | null }) => Promise<ChecksPage>): Promise<Checks> {
  const rows: CheckRow[] = [];
  const have = new Set<string>();
  let after: string | null = null;
  for (;;) {
    const page: ChecksPage = await ask({ first: Math.min(PAGE_MOST, shown - rows.length), after });
    const { matchChecks: p } = page;
    const before = rows.length;
    for (const row of p.rows) {
      if (!have.has(row.item.id)) {
        have.add(row.item.id);
        rows.push(row);
      }
    }
    after = p.nextCursor;
    if (!after || rows.length >= shown || rows.length === before) return { rows, total: p.total };
  }
}

/** What a row is called: a movie or a series by its title and year, an episode
 *  by its series and its number, "Pellam Bay · S01E04". */
export function checkName(item: CheckItem): string {
  if (item.type === 'episode' && item.series) {
    return [item.series.title, episodeLabel(item.seasonNumber, item.episodeNumber) || item.title].join(' · ');
  }
  return titled(item.title, item.year);
}

/** A line of a row: a name and the file's value; of length and year the
 *  match's beside it, "length 94 min · movie 141 min". */
export interface CheckLine {
  name: string;
  value: string;
  against?: { name: string; value: string };
}

/** What speaks against a match, a line each. */
export function checkLines(row: CheckRow): CheckLine[] {
  const { signs, viewers } = row.matchCheck;
  const other = row.item.type === 'series' ? W.series : W.movie;
  const lines: CheckLine[] = [];
  for (const s of signs) {
    if (s.kind === 'LENGTH' && s.file != null && s.match != null) lines.push({ name: W.length, value: W.minutes(s.file), against: { name: other, value: W.minutes(s.match) } });
    else if (s.kind === 'YEAR' && s.file != null && s.match != null) lines.push({ name: W.year, value: String(s.file), against: { name: other, value: String(s.match) } });
    else if (s.kind === 'NAME') lines.push({ name: W.name, value: W.differs });
  }
  if (viewers) lines.push({ name: W.viewers, value: fmtCount(viewers) });
  return lines;
}
