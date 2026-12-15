// The widths (px) of a table's own box at and below which its low columns, then
// its medium ones, drop under the row's first column, for the tables that
// would otherwise be wider than their box (the design system's DataTable does
// the moving, popinBelow). Each is the width the table needs plus one,
// measured in the harness (Chromium, 1500 px screen, every cell wrapping where
// it can) with the widest content the mock holds: low = what it needs with
// every column drawn; medium = what it needs without its low columns. The
// box is the table's own width, not the screen's. Pure, so npm test checks
// them under node.

export interface Popin {
  readonly low: number;
  readonly medium: number;
}

/** scans: source, status, started, files, inserted, updated need 448 px with
 *  the widest rows the mock holds (a long source, every status, 1,234,567
 *  files, 123,456 inserted, 654,321 updated); without inserted and updated
 *  (which then stand under the source), 313 px. Measured on a table with
 *  rows, by fresh loads at every width: an empty one needs only its header.
 *  The counts take the cell's own type since the design system's 0.11.0, so
 *  they are wider than they were. */
export const SCANS_POPIN: Popin = { low: 449, medium: 314 };

/** settings: key, value, type, description need 322 px; without the
 *  description, 229 px (without the type too, 154 px). */
export const SETTINGS_POPIN: Popin = { low: 323, medium: 230 };

/** a title's list: poster, title, type, year, has original, original,
 *  package, packaged, status need 584 px, the header of has original on two
 *  lines (wrapHeader; on one line, 612 px); without the three sizes and has
 *  original, 401 px (without type, year and packaged too, 199 px). Both edges
 *  measured again with the design system's 0.11.0, by fresh loads at every
 *  width: the same. */
export const TITLES_POPIN: Popin = { low: 585, medium: 422 };

/** a title's assets: kind, path, codec, res, mb, audio need 373 px with the
 *  widest row the mock holds (packaged, hevc, 3840x2160, eac3 8ch, 123456
 *  MB, a long path); without codec and res, under 236 px (without mb and
 *  audio too, 123 px). */
export const ASSETS_POPIN: Popin = { low: 374, medium: 237 };

/** the rules' summary by rule: rule, titles, now, after need 346 px; without
 *  after, 271 px (without now too, 196 px). */
export const BY_RULE_POPIN: Popin = { low: 347, medium: 272 };

/** a title's tracks: track, title tag, format, forced, package, source, set,
 *  plays as need 719 px, the header of title tag on two lines (wrapHeader; on
 *  one line, 747 px); without the first five low ones, 418 px (without set
 *  too, 302 px). Both edges measured again with the design system's 0.11.0,
 *  by fresh loads at every width: the same. */
export const TRACKS_POPIN: Popin = { low: 720, medium: 419 };

/** the rules' titles, in the screen widths where the box does not scroll
 *  sideways (a screen of 720 px and below: the box is 630 px and less): every
 *  column needs 1301 px, without the low ones 836 px, without the medium ones
 *  too 242 px. Above 720 the box scrolls by design, its table as wide as its
 *  columns, so the widths do not apply there. */
export const RESULTS_POPIN: Popin = { low: 720, medium: 720 };

/** The screen width (CSS) from which the rules' titles box scrolls sideways:
 *  45.0625 rem at 16 px, 721 px. Below it the table is the box's width. */
export const RESULTS_WIDE_QUERY = '(min-width: 45.0625rem)';

/** The pop-in of the rules' titles for a screen that is wide (the box
 *  scrolls, the table as wide as its columns: nothing drops) or narrow
 *  (RESULTS_POPIN, the table is the box's width and always below it). The
 *  layout then follows the screen's width alone, never how the table got
 *  its width (the design system pops in by the table's own width, which the
 *  scrolling box lets grow wider than the width it was narrowed to). */
export function resultsPopin(wide: boolean): Popin {
  return wide ? { low: 0, medium: 0 } : RESULTS_POPIN;
}

/** a person's credits: title, series, episode, year, role, job, character,
 *  episodes need 483 px; without year, job, character and episodes, 222 px
 *  (without series and episode too, 99 px). */
export const CREDITS_POPIN: Popin = { low: 484, medium: 223 };
