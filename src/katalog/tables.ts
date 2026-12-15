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

/** scans: source, status, started, files, inserted, updated need 371 px;
 *  without inserted and updated, 233 px (without files too, 182 px). */
export const SCANS_POPIN: Popin = { low: 372, medium: 234 };

/** settings: key, value, type, description need 322 px; without the
 *  description, 229 px (without the type too, 154 px). */
export const SETTINGS_POPIN: Popin = { low: 323, medium: 230 };

/** a title's list: poster, title, type, year, has original, original,
 *  package, packaged, status need 640 px; without the three sizes and has
 *  original, 401 px (without type, year and packaged too, 199 px). */
export const TITLES_POPIN: Popin = { low: 641, medium: 422 };

/** a title's assets: kind, path, codec, res, mb, audio need 358 px; without
 *  codec and res, 223 px (without mb and audio too, 123 px). */
export const ASSETS_POPIN: Popin = { low: 359, medium: 224 };

/** the rules' summary by rule: rule, titles, now, after need 346 px; without
 *  after, 271 px (without now too, 196 px). */
export const BY_RULE_POPIN: Popin = { low: 347, medium: 272 };

/** a title's tracks: track, title tag, format, forced, package, source, set,
 *  plays as need 748 px; without the first five low ones, 418 px (without set
 *  too, 302 px). */
export const TRACKS_POPIN: Popin = { low: 749, medium: 419 };

/** the rules' titles, in the screen widths where the box does not scroll
 *  sideways (a screen of 720 px and below: the box is 630 px and less): every
 *  column needs 1301 px, without the low ones 836 px, without the medium ones
 *  too 242 px. Above 720 the box scrolls by design, its table as wide as its
 *  columns, so the widths do not apply there. */
export const RESULTS_POPIN: Popin = { low: 720, medium: 720 };

/** a person's credits: title, series, episode, year, role, job, character,
 *  episodes need 483 px; without year, job, character and episodes, 222 px
 *  (without series and episode too, 99 px). */
export const CREDITS_POPIN: Popin = { low: 484, medium: 223 };
