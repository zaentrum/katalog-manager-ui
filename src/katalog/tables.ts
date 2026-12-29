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

/** the view scans: when, library, started by, state, added, changed, gone,
 *  passed over and took. The edges are the specification's: a column marked
 *  first moves at 720 px or less, one marked second at 480 px or less. With
 *  the widest rows the mock holds the table needs 718 px with every column,
 *  429 px without the first ones to move and 261 px with when, library and
 *  state alone. */
export const SCANS_POPIN: Popin = { low: 720, medium: 480 };

/** leftovers: title, removed on, kind, folder, size, state and the row's
 *  menu. A folder's path wraps where it must, so the edges are not a measured
 *  need: they are the specification's, as the view scans has them. Kind and
 *  size move first; removed on, folder and state at the second edge, without
 *  which the table is wider than a phone. */
export const LEFTOVERS_POPIN: Popin = { low: 720, medium: 480 };

/** storages: name, state, new titles, size, free, promised, leaves free, when
 *  full, titles and the row's menu need 726 px; without the columns marked
 *  first (all but name, state, free and the menu), 303 px (name and the menu
 *  alone, 140 px, since when an away storage is gone under the name). The
 *  second edge is the specification's. */
export const STORAGES_POPIN: Popin = { low: 727, medium: 480 };

/** storages with finished titles, to go and not moved: with every column the
 *  table needs 902 px; without the columns marked first, 303 px. The second
 *  edge is the specification's, as without those columns. */
export const STORAGES_PASSING_POPIN: Popin = { low: 903, medium: 480 };

/** the table moves: title, from, to, state, waits for, size, done and the
 *  row's menu. A file's path wraps where it must, so the edges are not a
 *  measured need: they are those of the leftovers. With the widest rows the
 *  mock holds it needs 514 px with every column and 345 px without from, size
 *  and done; at the second edge title and the menu stand alone, as with the
 *  text at 200 % the state has no room beside them on a phone. */
export const MOVES_POPIN: Popin = { low: 720, medium: 480 };

/** scans of an older katalog-manager: when, state, files, inserted, updated.
 *  Measured with the widest rows of the view as it was, which had these and a
 *  column more. */
export const OLDER_SCANS_POPIN: Popin = { low: 479, medium: 344 };

/** A box narrower than this many root font sizes can't hold when, library and
 *  state beside each other: library and state move under the date too. */
export const SCANS_NARROW_REM = 17;

/** settings: key, value, type, description need 322 px; without the
 *  description, 229 px (without the type too, 154 px). */
export const SETTINGS_POPIN: Popin = { low: 323, medium: 230 };

/** the view titles: title with its poster, type, year, library, match, has
 *  original, original, package, packaged, status, added need 870 px; without
 *  the low ones (has original, the two sizes, packaged, added), 451 px
 *  (without year, library and match too, 233 px). The medium edge is the
 *  specification's: a column that moves second does so at 480 px, above the
 *  452 that the table needs. Measured with the design system's 0.11.8. */
export const TITLES_POPIN: Popin = { low: 871, medium: 480 };

/** the view series with its column missing: with every column it needs 960 px,
 *  the header "files gone" on two lines where it must (at 1280 the box has
 *  976), so its columns marked first move at 961 px or less; the second ones
 *  at the specification's 480 px. */
export const SERIES_GAPS_POPIN: Popin = { low: 961, medium: 480 };

/** the view missing: series, episode, title and aired. None moves first;
 *  title and aired move at the specification's 480 px. */
export const MISSING_POPIN: Popin = { low: 480, medium: 480 };

/** The view titles' narrow boxes, in root font sizes, where a title would
 *  break in the middle of its words. Below the first the poster goes: a 320 px
 *  phone's box is 278 px, 17 of them. Below the second type and status drop
 *  under the title as well: with the text at 200 % that box is under 9. */
export const TITLES_POSTER_REM = 20;
export const TITLES_NARROW_REM = 16;

/** Whether a box is narrower than rem root font sizes, so that the edge moves
 *  with the text size, as one in px does not. A box not laid out yet (0) is
 *  not narrow. */
export function narrowerThan(width: number, rootFontPx: number, rem: number): boolean {
  return width > 0 && width < rem * rootFontPx;
}

/** a title's files: kind, storage, path, video, audio, subtitles, size and
 *  checked need 1133 px, with a path keeping room for a folder named by an id
 *  (37 characters) and every value kept whole, the longest of them a track's
 *  "foreign-language parts added"; kind, storage and path need 584 px with that
 *  line under the kind. Below the first edge what is in a file drops under its
 *  row, below the second all but the kind, so that a path has the table's
 *  width. In a box from ASSETS_ONE_FILE_FROM up to the first edge nothing
 *  drops: kind and storage stand above the path, in one column. */
export const ASSETS_POPIN: Popin = { low: 1134, medium: 585 };

/** With kind and storage above the path in one column, video, audio,
 *  subtitles, size and checked still stand beside it: that needs 957 px. From
 *  this width up to ASSETS_POPIN.low the table takes that form, so that an
 *  original can be compared with its package in a 1280 px window. */
export const ASSETS_ONE_FILE_FROM = 958;
/** The pop-in of that form: nothing drops. */
export const ONE_FILE_POPIN: Popin = { low: 0, medium: 0 };

/** the rules' summary by rule: rule, titles, now, after need 346 px; without
 *  after, 271 px (without now too, 196 px). */
export const BY_RULE_POPIN: Popin = { low: 347, medium: 272 };

/** a title's fields: field, value, source. The value wraps to what is left;
 *  the source drops under the field in a phone's box. */
export const FIELDS_POPIN: Popin = { low: 420, medium: 420 };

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
