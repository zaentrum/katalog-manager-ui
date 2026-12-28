// What is in a title's files, as the table files on disk says it (K.C43). No
// React, so `npm test` runs it under node as it is.
import { languageName } from './tracks.ts';
import { FILE_WORDS as W } from './words.ts';

export interface FileVideo {
  codec: string | null;
  bitDepth: number | null;
  width: number | null;
  height: number | null;
  range: string | null;
  bitrateKbps: number | null;
  copied: boolean;
}
export interface FileAudio {
  language: string | null;
  variant: string | null;
  codec: string | null;
  channels: number | null;
  purpose: string | null;
}
export interface FileSubtitle {
  language: string | null;
  variant: string | null;
  kind: string;
  from: string;
}

/** What katalog-manager says is in one file; null where no record says it. */
export interface FileContents {
  id: string;
  video: FileVideo | null;
  audio: FileAudio[] | null;
  subtitles: FileSubtitle[] | null;
  /** of a package, how it was verified last, in the words of the server */
  checked: string | null;
}

/** Asked apart from the item, once the tab files is open: the page opens
 *  without reading a record. */
export const CONTENTS_Q = `query ItemFiles($id: ID!) {
  item(id: $id) {
    assets {
      id checked
      video { codec bitDepth width height range bitrateKbps copied }
      audio { language variant codec channels purpose }
      subtitles { language variant kind from }
    }
  }
}`;

/** True for the refusal of a katalog-manager that does not say what is in a
 *  file. */
export function noContents(error: string | null | undefined): boolean {
  return !!error && /Cannot query field "(video|audio|subtitles|checked)" on type "PlaybackAsset"/.test(error);
}

/** A package is its folder: the path without the record a katalog-manager
 *  older than the contents names it by. */
export function fileFolder(kind: string | null, path: string): string {
  return kind === 'packaged' ? path.replace(/\/package\.json$/, '') : path;
}

/** A picture's values, written "HEVC 10 bit · 1920 × 804 · SDR · copied". One
 *  the record does not have is left out. */
export function videoValues(v: FileVideo): string[] {
  const codec = [v.codec, v.bitDepth ? `${v.bitDepth} bit` : null].filter(Boolean).join(' ');
  const rate = v.copied ? W.copied : v.bitrateKbps ? `${(v.bitrateKbps / 1000).toFixed(1)} Mbit/s` : null;
  return [codec, v.width && v.height ? `${v.width} × ${v.height}` : null, v.range, rate].filter((x): x is string => !!x);
}

/** A count of channels as its layout, "5.1"; "" for none. */
export function layout(channels: number | null): string {
  if (!channels) return '';
  const known: Record<number, string> = { 1: '1.0', 2: '2.0', 3: '2.1', 4: '4.0', 5: '5.0', 6: '5.1', 7: '6.1', 8: '7.1' };
  return known[channels] ?? `${channels} ${W.channels}`;
}

/** A language by its name, as katalog-manager writes it: with the variant its
 *  record names, which wins over what the code says, "Chinese (Cantonese)";
 *  without one, with what the code says, "Chinese (Simplified)". "Unknown" and
 *  "No dialogue" have no variant. */
export function fileLanguage(code: string | null, variant: string | null): string {
  const name = languageName(code);
  const none = ['', 'und', 'zxx'].includes((code ?? '').trim().toLowerCase());
  return variant && !none ? `${name.replace(/ \(.*\)$/, '')} (${variant})` : name;
}

/** A track's line: its language, and what follows it. The line may break
 *  between the two, never inside one. */
export interface TrackLine {
  language: string;
  rest: string;
}

export function audioLine(a: FileAudio): TrackLine {
  const purpose = a.purpose === 'commentary' ? W.commentary : a.purpose === 'description' ? W.audioDescription : null;
  return { language: fileLanguage(a.language, a.variant), rest: [a.codec, layout(a.channels), purpose].filter(Boolean).join(' ') };
}

const KINDS: Record<string, string> = {
  sdh: W.cc,
  forced: W.foreignParts,
  'signs-songs': W.signsSongs,
  lyrics: W.lyrics,
  commentary: W.commentary,
};

/** A subtitle's line, without the mark of an added one, which stands beside
 *  it. */
export function subtitleLine(s: FileSubtitle): TrackLine {
  return { language: fileLanguage(s.language, s.variant), rest: KINDS[s.kind] ?? '' };
}

/** How many tracks of a list are seen before "+8" opens the rest. */
export const SEEN = 4;

/** The lines seen of a list, and how many stand behind "+8": as many whether
 *  the list is open or not. */
export function seen<T>(lines: readonly T[], open: boolean): { shown: readonly T[]; more: number } {
  const more = Math.max(lines.length - SEEN, 0);
  return { shown: open || more === 0 ? lines : lines.slice(0, SEEN), more };
}

/** What says that a title's files changed: each one's id and size. */
export function filesChanged(files: readonly { id?: string; path: string; sizeBytes?: number | null; sizeMB: number | null }[]): string {
  return files.map((f) => `${f.id ?? f.path} ${f.sizeBytes ?? f.sizeMB}`).join('\n');
}
