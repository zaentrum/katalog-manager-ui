// Pure helpers for encoding a title again: no React, no DOM, so `npm test`
// runs them under node as they are.

import { fmtCount } from './numbers.ts';
import { FAILURE_FACTS, REENCODE_WORDS } from './words.ts';

/** What katalog-manager's reencodeItem answers. */
export interface ReencodeResult {
  itemId: string;
  titles: number; // the movie or episode, or the series' episodes with a file
  reencoded: number; // of them, those encoded again
  busy: number; // those left alone: a transcode or package of them is running
  notSent: number; // those whose event could not be sent
  message: string;
}

/** True for the titles katalog-manager encodes again: a movie, an episode,
 *  and a series, whose episodes it encodes. */
export function canReencode(type: string): boolean {
  return type === 'movie' || type === 'episode' || type === 'series';
}

/** What the confirm says a re-encode of the title does, as facts, a name and
 *  its value each: the title, what it encodes (a series: each episode with a
 *  file), what plays meanwhile, what viewers do when packaging starts, and
 *  what is left alone. The values are REENCODE_WORDS'. */
export function reencodeDialogFacts(type: string, title: string): { name: string; value: string }[] {
  return [
    { name: 'title', value: title },
    { name: REENCODE_WORDS.encodes, value: type === 'series' ? REENCODE_WORDS.eachEpisode : REENCODE_WORDS.theTitle },
    { name: REENCODE_WORDS.settings, value: REENCODE_WORDS.current },
    { name: REENCODE_WORDS.meanwhile, value: REENCODE_WORDS.currentPackage },
    { name: REENCODE_WORDS.packagingStarts, value: REENCODE_WORDS.onDemand },
    { name: REENCODE_WORDS.onDemand, value: REENCODE_WORDS.untilComplete },
    { name: REENCODE_WORDS.viewers, value: REENCODE_WORDS.startAgain },
    { name: REENCODE_WORDS.running, value: REENCODE_WORDS.leftAlone },
  ];
}

/** True when the re-encode started anything: a title encoded again. One that
 *  started nothing (each title left alone, no file, its event not sent)
 *  keeps its dialog open, saying why. */
export function reencodeStarted(r: ReencodeResult): boolean {
  return r.reencoded > 0;
}

/** How a re-encode went: "started" where every title was, "partly" where
 *  some were and others left alone (busy) or not sent, "none" where it
 *  started nothing. */
export function reencodeOutcome(r: ReencodeResult): 'started' | 'partly' | 'none' {
  if (r.reencoded <= 0) return 'none';
  return r.busy + r.notSent > 0 ? 'partly' : 'started';
}

/** The counts of a re-encode, each a name and its value, a zero as "0"; and,
 *  where the server said why, its words as "details". */
export function reencodeFacts(r: Pick<ReencodeResult, 'reencoded' | 'busy' | 'notSent'> & { message?: string | null }, lang?: string): { name: string; value: string }[] {
  const said = r.message?.trim();
  return [
    { name: 'started', value: fmtCount(r.reencoded, lang) },
    { name: 'busy', value: fmtCount(r.busy, lang) },
    { name: 'not sent', value: fmtCount(r.notSent, lang) },
    ...(said ? [{ name: FAILURE_FACTS.details, value: said }] : []),
  ];
}
