// The made-up library of the missing episodes (?mock=gaps): series with the
// lists of their episodes, as katalog-manager answers them once it keeps
// them. The titles, days and numbers are those of the specification's figures,
// which are of 28 December 2026. ?mock=gapsbig adds the awkward ones: a
// series of 1,000 episodes, one with 40 seasons, a title of one very long
// word, and episodes without a title and without a day.

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const weekly = (first, n) => new Date(Date.parse(first) + n * 7 * 86_400_000).toISOString().slice(0, 10);

// an episode that is there, and one of the list that isn't
const there = (season, episode, title, minutes, more = {}) => ({ season, episode, title, minutes, ...more });
const lacks = (season, episode, title, airDate, aired = true) => ({ season, episode, title, airDate, aired });

const series = (id, title, year, more) => ({
  id, title, year, state: 'READ', readAt: '2026-12-27T08:00:00Z', library: 'shows', match: 'MATCHED', status: 'DONE',
  genres: ['Drama'], size: null, added: '2026-12-01', there: [], absent: [], unlisted: [], ...more,
});

// numbered episodes of a season without a name of their own
const plain = (season, numbers) => numbers.map((n) => there(season, n, `Episode ${n}`, 40 + (n % 17)));

const SEASON_1 = [
  [1, 'Low Water', 52], [2, 'The Harbour Book', 49], [3, 'Salt Ledger', 51], [5, 'Night Ferry', 48], [6, 'The Second Bell', 50],
  [8, 'Breakwater', 47], [9, 'What the Gulls Saw', 53], [10, 'Spring Tide', 58],
];
const SEASON_2 = ['After the Flood', 'The Spare Key', 'Ledger of Tides', 'The Customs Seal', 'Lamps Out', 'Driftwood', 'The Lock Keeper', 'Ebb'];
const OSTROW_4 = ['Back Ashore', 'The Second Manifest', 'Bonded Goods', 'Undertow', 'The Tally', 'Red Buoy', 'Short Weight', 'The Night Shift', 'Ballast'];

const FIGURES = [
  series('g1', 'Pellam Bay', 2019, {
    size: 61.8e9, added: '2026-12-21', genres: ['Drama', 'Mystery'],
    there: [
      ...SEASON_1.map(([n, title, min]) => there(1, n, title, min)),
      there(3, 1, 'Return Crossing', 55), there(3, 2, 'The Pilot’s House', 50), there(3, 4, 'Fog Signal', 49), there(3, 5, 'Under the Pier', 51),
    ],
    absent: [
      lacks(1, 4, 'The Weir', '2019-02-24'), lacks(1, 7, 'Grey Morning', '2019-03-17'),
      ...SEASON_2.map((title, i) => lacks(2, i + 1, title, weekly('2021-05-02', i))),
      lacks(3, 3, 'The Chart Room', '2026-12-06'), lacks(3, 6, 'The Sluice Gate', '2026-12-27'),
      lacks(3, 7, 'Slack Water', '2027-01-03', false), lacks(3, 8, 'The Last Boat', null, false),
    ],
  }),
  series('g2', 'Halvord', 2021, { size: 118.2e9, added: '2026-12-14', there: [1, 2, 3].flatMap((s) => plain(s, range(1, 10))) }),
  series('g3', 'The Ressel Line', 2017, {
    size: 44.1e9, added: '2026-11-30', status: 'FILE_GONE',
    there: plain(1, [1, 2, 3, 5, 6, 7, 8, 9, 10, 13]).map((e) => (e.episode === 2 ? { ...e, gone: true } : e)),
    absent: [lacks(1, 4, 'Points', '2017-09-26'), lacks(1, 11, 'The Signal Box', '2017-11-14'), lacks(1, 12, 'End of the Line', '2017-11-21')],
  }),
  series('g4', 'Galdmere', 2023, {
    size: 72.5e9, added: '2026-11-08', status: 'RUNNING',
    there: [...plain(1, range(1, 8)), ...plain(2, range(1, 8)).map((e) => (e.episode > 6 ? { ...e, running: true } : e))],
    absent: [lacks(2, 9, 'The Long Road Down', '2026-12-07'), lacks(2, 10, 'Thaw', '2026-12-14')],
  }),
  series('g5', 'Ostrow Harbour', 2015, {
    size: 96.4e9, added: '2026-10-19', library: 'archive',
    there: [...plain(1, range(1, 6).concat([9, 10])), ...plain(2, range(1, 13)), ...plain(3, range(1, 14)), ...plain(5, range(1, 9))],
    absent: [
      lacks(1, 7, 'Harbour Dues', '2015-03-15'), lacks(1, 8, 'Low Season', '2015-03-22'),
      ...OSTROW_4.map((title, i) => lacks(4, i + 1, title, weekly('2018-10-07', i))),
      lacks(5, 10, 'Dry Dock', '2026-12-06'), lacks(5, 11, 'Cold Store', '2026-12-13'), lacks(5, 12, 'Lantern Tide', '2026-12-20'),
    ],
  }),
  series('g6', 'Quillfeather', 2012, {
    size: 38.9e9, added: '2026-09-02', state: 'NOT_MATCHED', readAt: null, match: 'NOT_MATCHED',
    there: [...plain(1, range(1, 10)), ...plain(2, range(1, 10))],
  }),
  series('g7', 'Marrow Creek', 2020, { size: 57.3e9, added: '2026-07-15', there: plain(1, range(1, 26)) }),
  series('g8', 'Tin Orchard', 2022, {
    size: 19.7e9, added: '2026-05-06', state: 'NUMBERS_DIFFER', unlisted: ['g8s1e6'],
    there: [
      there(1, 1, 'Grafting', 44), there(1, 2, 'The Frost Line', 43), there(1, 3, 'Windfall', 45),
      there(1, 4, 'Cider House', 42), there(1, 5, 'Canker', 46), there(1, 6, 'Harvest Home', 61),
    ],
  }),
];

export const LONG_WORD = 'Unbroken'.padEnd(52, 'x');

const AWKWARD = [
  series('b1', 'The Long Count', 2001, {
    added: '2026-04-01',
    there: range(1, 1000).filter((n) => n % 2).map((n) => there(1, n, `Count ${n}`, 24)),
    absent: range(1, 1000).filter((n) => n % 2 === 0).map((n) => lacks(1, n, `Count ${n}`, weekly('2001-01-07', n))),
  }),
  series('b2', 'Forty Winters', 1984, {
    added: '2026-03-01',
    there: range(1, 40).filter((s) => s % 5).flatMap((s) => [there(s, 1, `Winter ${s}, first`, 50), there(s, 2, `Winter ${s}, second`, 50)]),
    absent: range(1, 40).flatMap((s) => (s % 5 ? [lacks(s, 3, `Winter ${s}, third`, weekly('1984-01-01', s * 52))] : [1, 2, 3].map((n) => lacks(s, n, `Winter ${s}, ${n}`, weekly('1984-01-01', s * 52 + n))))),
  }),
  series('b3', LONG_WORD, 2011, {
    added: '2026-02-01',
    there: [there(1, 1, LONG_WORD, 45)],
    absent: [lacks(1, 2, LONG_WORD, '2011-05-05'), lacks(1, 3, null, '2011-05-12'), lacks(1, 4, null, null, false)],
  }),
  // nothing there: a series only its list has seasons of
  series('b4', 'Nothing Yet', 2026, {
    added: '2026-01-01',
    absent: [lacks(1, 1, 'First Light', '2026-11-01'), lacks(2, 1, null, null, false)],
  }),
];

const LIBRARIES = [
  { id: 'shows', name: 'Shows', scanMode: 'MANUAL', scanInterval: null, nextScan: null, watching: 'OFF', watchingNote: null },
  { id: 'archive', name: 'Archive', scanMode: 'MANUAL', scanInterval: null, nextScan: null, watching: 'OFF', watchingNote: null },
];

const all = (scenario) => (scenario === 'gapsbig' ? [...FIGURES, ...AWKWARD] : FIGURES);

const known = (s) => s.state === 'READ';
const gapCount = (s) => (known(s) ? s.absent.filter((a) => a.aired).length : null);
const absentOf = (s) => (known(s) ? s.absent : []);
const idOf = (s, e) => `${s.id}s${e.season}e${e.episode}`;

const numbers = (s) => ({
  catalogStatus: s.status,
  seasonCount: new Set(s.there.map((e) => e.season)).size,
  episodeCount: s.there.length,
  readyEpisodeCount: s.there.filter((e) => !e.gone && !e.running).length,
  goneEpisodeCount: s.there.filter((e) => e.gone).length,
  episodeBytes: s.size,
});

const row = (s) => ({
  id: s.id, type: 'series', title: s.title, year: s.year, posterUrl: null, isPackaged: true, overallStatus: { overallStatus: 'complete' },
  inLibrary: { id: s.library, name: LIBRARIES.find((l) => l.id === s.library).name }, match: s.match, createdAt: `${s.added}T10:00:00Z`,
  hasOriginal: null, originalBytes: null, packageBytes: null, ...numbers(s), gapCount: gapCount(s),
});

// the filter missing and a row's value to sort by; no function is looked up by
// a name the request brings
const picked = (gaps, n) => (gaps === 'SOME' ? n > 0 : gaps === 'NONE' ? n === 0 : n === null);
function valueOf(sort, r) {
  switch (sort) {
    case 'TITLE': return r.title.toLowerCase();
    case 'YEAR': return r.year;
    case 'SEASONS': return r.seasonCount;
    case 'EPISODES': return r.episodeCount;
    case 'GAPS': return r.gapCount;
    case 'READY_EPISODES': return r.readyEpisodeCount;
    case 'GONE_EPISODES': return r.goneEpisodeCount;
    case 'EPISODES_SIZE': return r.episodeBytes;
    default: return r.createdAt;
  }
}
const compare = (x, y, dir) =>
  // one without the value comes last either way
  x == null || y == null ? (x == null) - (y == null) : dir * (typeof x === 'string' ? x.localeCompare(y) : x - y);

function titles(vars, scenario) {
  const search = (vars.search ?? '').trim().toLowerCase();
  const value = (r) => valueOf(vars.sort, r);
  const dir = (vars.descending ?? vars.sort !== 'TITLE') ? -1 : 1;
  return all(scenario)
    .map(row)
    .filter((r) => !search || r.title.toLowerCase().includes(search))
    .filter((r) => vars.year == null || r.year === vars.year)
    .filter((r) => !vars.library || r.inLibrary.id === vars.library)
    .filter((r) => !vars.match || r.match === vars.match)
    .filter((r) => !vars.gaps || picked(vars.gaps, r.gapCount))
    .sort((a, b) => compare(value(a), value(b), dir) || a.title.localeCompare(b.title));
}

function gapRows(vars, scenario) {
  const search = (vars.search ?? '').trim().toLowerCase();
  const rows = all(scenario)
    .filter((s) => (!vars.library || s.library === vars.library) && (!vars.series || s.id === vars.series))
    .flatMap((s) =>
      absentOf(s)
        .filter((a) => a.aired)
        .filter((a) => !search || s.title.toLowerCase().includes(search) || (a.title ?? '').toLowerCase().includes(search))
        .map((a) => ({ series: s, seasonNumber: a.season, episodeNumber: a.episode, title: a.title, airDate: a.airDate })),
    );
  const bySeries = vars.sort === 'SERIES';
  const dir = (vars.descending ?? !bySeries) ? -1 : 1;
  const place = (a, b) => a.series.title.localeCompare(b.series.title) || a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber;
  return rows.sort((a, b) => (bySeries ? dir * a.series.title.localeCompare(b.series.title) : dir * a.airDate.localeCompare(b.airDate)) || place(a, b));
}

// a page of rows after a cursor, which belongs to the question it was made for
function page(rows, vars) {
  const of = JSON.stringify({ ...vars, first: null, after: null, filtered: null });
  let from = 0;
  if (vars.after) {
    const [asked, at] = JSON.parse(Buffer.from(String(vars.after), 'base64url').toString());
    if (asked !== of) return { errors: [{ message: 'after is a cursor of other filters or another order', extensions: { code: 'BAD_CURSOR' } }] };
    from = at;
  }
  const first = vars.first >= 1 && vars.first <= 200 ? vars.first : 50;
  const to = from + first;
  return { total: rows.length, nextCursor: to < rows.length ? Buffer.from(JSON.stringify([of, to])).toString('base64url') : null, rows: rows.slice(from, to) };
}

function item(s) {
  const n = numbers(s);
  return {
    id: s.id, type: 'series', title: s.title, year: s.year, tagline: null, rating: null, description: 'A made-up series.',
    posterUrl: null, backdropUrl: null, runtimeMin: null, isPackaged: false, metadataLocked: false,
    overallStatus: { overallStatus: 'complete', doneCount: 3, totalSteps: 5 }, processingSteps: [], tracks: [], assets: [], segments: [],
    chapters: [], trailerLinks: [], genres: s.genres.map((name) => ({ name })), tags: [], externalIds: [], diagnostics: null,
    people: ['Ilse Marwick', 'Tobias Renn', 'Edda Falk', 'Orm Kessel'].map((name, i) => ({ id: `c${i}`, role: 'cast', job: null, character: null, order: i + 1, episodeCount: null, person: { id: `p${i + 1}`, name } })),
    episodeCount: n.episodeCount, trackCount: null, seasonNumber: null, episodeNumber: null, ...n,
    ageRating: { minAge: 12, minAgeOverride: null, effectiveMinAge: 12 }, series: null, previousEpisode: null, nextEpisode: null,
    gapCount: gapCount(s),
    episodeList: {
      state: s.state, readAt: s.readAt,
      absent: absentOf(s).map((a) => ({ seasonNumber: a.season, episodeNumber: a.episode, title: a.title, airDate: a.airDate, aired: a.aired })),
      unlisted: s.unlisted,
    },
  };
}

const episodes = (s, offset) =>
  [...s.there]
    .sort((a, b) => a.season - b.season || a.episode - b.episode)
    .slice(offset, offset + 200)
    .map((e) => ({
      id: idOf(s, e), title: e.title, seasonNumber: e.season, episodeNumber: e.episode, runtimeMin: e.minutes, backdropUrl: null,
      catalogStatus: e.gone ? 'FILE_GONE' : e.running ? 'RUNNING' : 'DONE', ready: !e.gone && !e.running, fileGone: !!e.gone,
    }));

/** The answer to a request of the missing episodes' library, or null where it
 *  is none of its own and the harness's answers as it does. */
export function gapsAnswer(query, vars, scenario) {
  if (scenario !== 'gaps' && scenario !== 'gapsbig') return null;
  const one = all(scenario).find((s) => s.id === vars.id);
  if (/\bitem\s*\(id:/.test(query) && one) return { data: { item: item(one) } };
  if (/\bepisodes\s*\(seriesId:/.test(query) && one) return { data: { episodes: episodes(one, vars.offset ?? 0) } };
  if (/\bepisodeGaps\s*\(/.test(query)) {
    const got = page(gapRows(vars, scenario), vars);
    if (got.errors) return got;
    const unknownSeries = all(scenario).filter((s) => !known(s) && (!vars.library || s.library === vars.library)).length;
    const data = { episodeGaps: { ...got, unknownSeries, rows: got.rows.map((r) => ({ ...r, series: { id: r.series.id, title: r.series.title } })) } };
    if (vars.filtered) data.all = { total: gapRows({}, scenario).length };
    return { data };
  }
  if (/\btitles\s*\(/.test(query) && vars.view === 'SERIES') {
    const got = page(titles(vars, scenario), vars);
    if (got.errors) return got;
    const data = { titles: got };
    if (vars.filtered) data.all = { total: all(scenario).length };
    return { data };
  }
  if (/\blibraries\s*\{/.test(query)) return { data: { libraries: LIBRARIES } };
  return null;
}

const cell = (v) => (/[",\r\n]/.test(String(v ?? '')) ? `"${String(v).replaceAll('"', '""')}"` : String(v ?? ''));
const lines = (rows) => `${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

export const GAPS_CSV_PARAMETERS = ['search', 'library', 'series', 'sort', 'descending'];

/** gaps.csv: every missing episode the parameters keep, in the order asked. */
export function gapsCsv(q, scenario) {
  const vars = {
    search: q.get('search'), library: q.get('library'), series: q.get('series'),
    sort: q.get('sort')?.toUpperCase() ?? 'AIRED', descending: q.get('descending') ? q.get('descending') === 'true' : null,
  };
  const rows = scenario === 'gaps' || scenario === 'gapsbig' ? gapRows(vars, scenario) : [];
  return lines([
    ['series', 'season', 'episode', 'title', 'aired', 'library', 'series_id'],
    ...rows.map((r) => [r.series.title, r.seasonNumber, r.episodeNumber, r.title, r.airDate, LIBRARIES.find((l) => l.id === r.series.library).name, r.series.id]),
  ]);
}
