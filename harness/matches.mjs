// The harness's titles that are matched by hand, and what katalog-manager says
// of a match: a movie matched to the wrong one, one without a match, one
// described by hand, a series and its episode. All of it made up.
//
// ?mock=nomatching (and old, noviews) is a katalog-manager without matching by
// hand. mock-fail: identify=changed|nokey|unavailable|busy|notdone|written,
// matchCandidates=nokey|unavailable|none, describeByHand=changed.

const OLD = new Set(['old', 'noviews', 'nomatching']);

const MEDIA = '/var/lib/katalog';
const uid = (n) => `${String(n).repeat(8).slice(0, 8)}-0000-4000-8000-000000000001`;

// the films the reference database of the harness knows
const FILMS = [
  { tmdbId: 990211, title: 'The Night Line', originalTitle: 'The Night Line', year: 1998, minutes: 96, art: 'rails' },
  { tmdbId: 990386, title: 'Night Line to Ostrow', originalTitle: 'Night Line to Ostrow', year: 1997, minutes: 118, art: 'boat', inLibrary: ['m001'] },
  { tmdbId: 990417, title: 'Harbour Lights', originalTitle: 'Harbour Lights', year: 2014, minutes: 141, art: 'light' },
  { tmdbId: 990552, title: 'The Orchard Path', originalTitle: 'Der Obstweg', year: 2003, minutes: 101, art: 'tree' },
  { tmdbId: 990619, title: 'Signal Hill', originalTitle: 'Signal Hill', year: 2011, minutes: 88, art: 'hill' },
  { tmdbId: 990733, title: 'The Glass Coast', originalTitle: 'The Glass Coast', year: 2009, minutes: 128, art: 'boat' },
  { tmdbId: 990801, title: 'Pellam Bay', originalTitle: 'Pellam Bay', year: 2019, minutes: null, art: 'light', series: true },
  { tmdbId: 990802, title: 'Pelham Bay Stories', originalTitle: 'Pelham Bay Stories', year: 2016, minutes: null, art: 'hill', series: true },
];

const movie = (id, n, fields) => ({
  id, n, type: 'movie', match: 'MATCHED', tmdb: null, revision: 1, answer: null, viewers: 0, signs: [], nameDiffers: false,
  searchedYear: null, fileMinutes: null, matchMinutes: null, art: 'tree', frame: false, hasFile: true, ...fields,
});

function seed() {
  return [
    movie('h1', 1, {
      title: 'Harbour Lights', year: 2014, tmdb: 990417, art: 'light', fileMinutes: 94, matchMinutes: 141, searchedYear: 1998, nameDiffers: true,
      signs: [{ kind: 'LENGTH', file: 94, match: 141 }, { kind: 'YEAR', file: 1998, match: 2014 }, { kind: 'NAME', file: null, match: null }],
      frame: true,
    }),
    movie('h2', 2, {
      title: 'The Glass Coast', year: 2009, tmdb: 990733, art: 'boat', fileMinutes: 61, matchMinutes: 128, searchedYear: 2009,
      signs: [{ kind: 'LENGTH', file: 61, match: 128 }],
    }),
    movie('h3', 3, { title: 'Signal Hill', year: null, match: 'NOT_MATCHED', art: 'frame', fileMinutes: 88, frame: true }),
    movie('h4', 4, { title: 'Regatta, the village film', year: 2004, match: 'BY_HAND', art: 'frame', fileMinutes: 42, frame: true }),
    {
      ...movie('p1', 5, { title: 'Pellam Bay', year: 2019, tmdb: 990802, art: 'hill', searchedYear: 2019, nameDiffers: true, signs: [{ kind: 'NAME', file: null, match: null }] }),
      type: 'series', episodeCount: 24, hasFile: false,
    },
    { ...movie('p1e4', 6, { title: 'The Tide', year: 2019, art: 'frame', frame: true, fileMinutes: 48, viewers: 3 }), type: 'episode', series: 'p1', season: 1, episode: 4 },
  ];
}

const titles = new Map(seed().map((t) => [t.id, t]));

export const allTitles = () => [...titles.values()];
export const titleOf = (id) => titles.get(id);
export const dropTitle = (id) => titles.delete(id);

/** The i-th of the made titles, for a long list: a movie with one sign. */
export function madeTitle(i) {
  const id = `x${i}`;
  if (titles.has(id)) return;
  const fileMinutes = 40 + (i % 50);
  titles.set(id, movie(id, 7, {
    title: `The Long Ferry, part ${i}`, year: 1990 + (i % 30), tmdb: 990417, art: ['light', 'rails', 'boat', 'tree', 'hill'][i % 5],
    fileMinutes, matchMinutes: fileMinutes + 40, searchedYear: null, signs: [{ kind: 'LENGTH', file: fileMinutes, match: fileMinutes + 40 }],
  }));
}

export const seenOf = (t) => `seen-${t.id}-${t.revision}-${t.match}-${t.answer?.answer ?? 'open'}`;

const art = (id, kind) => `/api/manage/artwork/${id}/${kind}`;

export function checkOf(t, scenario) {
  // a title without a match has none, unless somebody reported it
  if (t.match !== 'MATCHED' && !t.viewers) return null;
  const series = t.series ? titles.get(t.series) : null;
  return {
    seen: seenOf(t), revision: (series ?? t).revision, by: 'ENRICHMENT', at: '2026-12-20T09:00:00Z',
    signs: t.type === 'episode' ? [] : t.signs, nameDiffers: t.type === 'episode' ? false : t.nameDiffers,
    fileMinutes: t.type === 'movie' ? t.fileMinutes : null, matchMinutes: t.type === 'movie' ? t.matchMinutes : null,
    searchedYear: t.type === 'episode' ? null : t.searchedYear, answer: t.answer,
    // ?mock=viewers: a katalog-manager that counts who reported a match
    ...(scenario === 'viewers' ? { viewers: t.viewers } : {}),
  };
}

const assetsOf = (t) =>
  t.hasFile
    ? [{
        id: `${t.id}-original`,
        path: `${MEDIA}/movies/${uid(t.n).slice(0, 2)}/${uid(t.n)}/versions/${uid(t.n + 2)}/original.mkv`,
        storage: 'media',
        storagePath: `movies/${uid(t.n).slice(0, 2)}/${uid(t.n)}/versions/${uid(t.n + 2)}/original.mkv`,
        kind: 'primary', isPrimary: true, codec: 'h264', resolution: '1920x1080', sizeBytes: 2_100_000_000, sizeMB: 2002, audioCodec: 'aac', audioChannels: 2,
        durationMs: t.fileMinutes == null ? null : t.fileMinutes * 60_000,
      }]
    : [];

const fields = new Map();
function fieldsOf(t) {
  if (!fields.has(t.id)) {
    const described = t.match === 'BY_HAND';
    fields.set(t.id, {
      title: t.title, sortTitle: t.title.toLowerCase(), originalTitle: null, year: t.year, tagline: null,
      description: 'A made-up title of the harness.', genres: [{ name: 'drama' }], tags: [],
      ageRating: { minAge: null, minAgeOverride: null }, metadataLocked: false,
      fieldSources: Object.fromEntries(
        ['title', 'sortTitle', 'originalTitle', 'year', 'tagline', 'description', 'genres', 'tags', 'minAge'].map((f) => [f, described ? 'MANUAL' : null]),
      ),
    });
    const held = fields.get(t.id).fieldSources;
    Object.assign(held, { title: described ? 'MANUAL' : 'ENRICHMENT', year: t.year == null ? null : described ? 'MANUAL' : 'ENRICHMENT', description: 'ENRICHMENT' });
  }
  return fields.get(t.id);
}

// the whole title, as a title's page reads it
function itemOf(t, scenario) {
  const series = t.series ? titles.get(t.series) : null;
  return {
    id: t.id, type: t.type, rating: null, posterUrl: art(t.id, 'poster'), backdropUrl: art(t.id, 'backdrop'),
    runtimeMin: t.matchMinutes ?? t.fileMinutes, isPackaged: t.hasFile, coveredBy: null,
    ...fieldsOf(t),
    match: series ? series.match : t.match,
    matchCheck: checkOf(t, scenario),
    // the frame the analyzer took: the backdrop of a matched title, the only picture of one without a match
    artwork: t.frame ? [{ kind: t.match === 'MATCHED' ? 'backdrop' : 'poster', url: 'extracted:keyframe' }] : [],
    externalIds: t.tmdb ? [{ source: 'tmdb', externalId: String(t.tmdb) }] : [],
    overallStatus: { overallStatus: 'complete', doneCount: 5, totalSteps: 5 },
    processingSteps: [], tracks: [], assets: assetsOf(t), segments: [], chapters: [], trailerLinks: [], people: [], diagnostics: null,
    episodeCount: t.episodeCount ?? null, trackCount: t.hasFile ? 0 : null,
    seasonNumber: t.season ?? null, episodeNumber: t.episode ?? null,
    series: series ? { id: series.id, title: series.title } : null, previousEpisode: null, nextEpisode: null,
    catalogStatus: 'DONE', seasonCount: t.type === 'series' ? 3 : null, readyEpisodeCount: t.type === 'series' ? 24 : null,
    goneEpisodeCount: t.type === 'series' ? 0 : null, episodeBytes: t.type === 'series' ? 41_000_000_000 : null,
    gapCount: null, episodeList: null,
  };
}

// any other title of the harness: matched, with nothing against it
const plain = (id) => ({
  id, type: 'movie', match: 'MATCHED',
  matchCheck: { seen: `seen-${id}-1`, revision: 1, by: 'ENRICHMENT', at: null, signs: [], nameDiffers: false, fileMinutes: 96, matchMinutes: 96, searchedYear: null, answer: null },
});

const refused = (op, code, message) => ({ errors: [{ message, path: [op], extensions: { code } }] });
const changed = (op, id) => refused(op, 'MATCH_CHANGED', `${id} changed since you looked: its match, the answer to it or its file is another one now. Nothing was changed.`);
const unknownField = (message) => ({ errors: [{ message, locations: [{ line: 1, column: 1 }] }] });

function candidates(vars, mode) {
  if (mode === 'nokey') return refused('matchCandidates', 'NO_KEY', 'No key for the metadata service is set.');
  if (mode === 'unavailable') return refused('matchCandidates', 'ENRICHMENT_UNAVAILABLE', 'Enrichment gives no answer. Try again later.');
  if (mode === 'none') return { data: { matchCandidates: [] } };
  const t = titles.get(vars.id);
  const series = t?.type === 'series';
  const asked = (vars.title ?? '').trim().toLowerCase();
  const all = FILMS.filter((f) => !!f.series === series);
  let found;
  if (/^\d+$/.test(asked)) found = all.filter((f) => String(f.tmdbId) === asked);
  else if (asked) found = all.filter((f) => f.title.toLowerCase().includes(asked));
  else found = series ? all : all.slice(0, 3);
  if (vars.year != null) found = found.filter((f) => Math.abs(f.year - vars.year) <= 1);
  return {
    data: {
      matchCandidates: found.slice(0, 10).map((f) => ({
        tmdbId: f.tmdbId, title: f.title, originalTitle: f.originalTitle, year: f.year, minutes: f.minutes, description: null,
        posterUrl: art(`c${f.tmdbId}`, 'poster'), inLibrary: (f.inLibrary ?? []).map((id) => ({ id })),
      })),
    },
  };
}

// the title is matched to the film: what spoke against the old match is gone
function put(t, film) {
  Object.assign(t, {
    title: film.title, year: film.year, tmdb: film.tmdbId, art: film.art, match: 'MATCHED', revision: t.revision + 1,
    matchMinutes: film.minutes, signs: [], nameDiffers: false, answer: null,
  });
  fields.delete(t.id);
}

function identify(vars, mode) {
  const t = titles.get(vars.id);
  if (mode === 'notdone') return { data: { identify: { itemId: vars.id, status: 'not_found', message: 'No title matches that search.' } } };
  if (mode === 'changed') return changed('identify', vars.id);
  if (mode === 'nokey') return refused('identify', 'NO_KEY', 'No key for the metadata service is set.');
  if (mode === 'unavailable') return refused('identify', 'ENRICHMENT_UNAVAILABLE', 'Enrichment gives no answer. Nothing was changed. Try again later.');
  if (mode === 'busy') return refused('identify', 'CATALOG_BUSY', 'The catalog is busy. Nothing was changed. Try again.');
  if (t && vars.seen != null && vars.seen !== seenOf(t)) return changed('identify', vars.id);
  const film = FILMS.find((f) => f.tmdbId === vars.tmdbId);
  if (t && film) put(t, film);
  if (mode === 'written') return { data: { identify: { itemId: vars.id, status: 'failed', message: 'The pictures could not be written.' } } };
  return { data: { identify: { itemId: vars.id, status: 'done', message: null } } };
}

function describe(vars, mode, scenario) {
  const t = titles.get(vars.id);
  if (mode === 'changed' || (t && vars.seen != null && vars.seen !== seenOf(t))) return changed('describeByHand', vars.id);
  if (t && vars.on) Object.assign(t, { match: 'BY_HAND', tmdb: null, signs: [], nameDiffers: false, revision: t.revision + 1 });
  // the title as it is after the mark
  return { data: { describeByHand: t ? { id: vars.id, match: t.match, matchCheck: checkOf(t, scenario) } : { id: vars.id } } };
}

// updateItemFields of one of these titles
function write(vars) {
  const t = titles.get(vars.id);
  const held = fieldsOf(t);
  for (const [key, value] of Object.entries(vars.set ?? {})) {
    if (key === 'genres') held.genres = (value ?? []).map((name) => ({ name }));
    else if (key === 'tags') held.tags = value ?? [];
    else if (key === 'minAge') held.ageRating = { ...held.ageRating, minAgeOverride: value };
    else held[key] = value;
    held.fieldSources = { ...held.fieldSources, [key]: 'MANUAL' };
  }
  t.title = held.title;
  t.year = held.year;
  return { data: { updateItemFields: { id: vars.id, ...held } } };
}

/** The answer to a request about a match; null for any other request. */
export function matchAnswer(query, vars, scenario, mode) {
  const matching = /\b(matchCheck|matchCandidates|matchChecks|describeByHand|answerMatch)\b/.test(query);
  if (OLD.has(scenario) && matching) {
    if (/\bmatchCandidates\s*\(/.test(query)) return unknownField('Cannot query field "matchCandidates" on type "Query".');
    if (/\bmatchChecks\s*\(/.test(query)) return unknownField('Cannot query field "matchChecks" on type "Query".');
    if (/\bdescribeByHand\s*\(/.test(query)) return unknownField('Cannot query field "describeByHand" on type "Mutation".');
    if (/\banswerMatch\s*\(/.test(query)) return unknownField('Cannot query field "answerMatch" on type "Mutation".');
    return unknownField('Cannot query field "matchCheck" on type "Item".');
  }
  // a katalog-manager that doesn't count who reported a match
  if (scenario !== 'viewers' && /\bviewers\b/.test(query) && /\bmatchCheck\b/.test(query)) {
    return unknownField('Cannot query field "viewers" on type "MatchCheck".');
  }
  if (/\bmatchCandidates\s*\(/.test(query)) return candidates(vars, mode);
  if (/\bidentify\s*\(/.test(query)) return titles.has(vars.id) || mode ? identify(vars, mode) : null;
  if (/\bdescribeByHand\s*\(/.test(query)) return describe(vars, mode, scenario);
  if (/\bupdateItemFields\s*\(/.test(query)) return titles.has(vars.id) && !mode ? write(vars) : null;
  if (/\bitem\s*\(id:/.test(query)) {
    const t = titles.get(vars.id);
    if (t) return { data: { item: itemOf(t, scenario) } };
    return /\bquery (MatchState|MatchByHand|DescribeByHand)\b/.test(query) ? { data: { item: plain(vars.id) } } : null;
  }
  return null;
}

// ---- the pictures: plain drawings, a kind each

const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const rect = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
const dot = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const shape = (d, fill) => `<path d="${d}" fill="${fill}"/>`;

const POSTERS = {
  light: rect(0, 0, 120, 180, '#25506e') + dot(88, 36, 18, '#f2c774') + shape('M52 60h16l8 100H44z', '#e8e2d6') + shape('M49 90h22l2 20H47z', '#b5483c') + shape('M0 140q30-14 60 0t60 0v40H0z', '#12293a'),
  rails: rect(0, 0, 120, 180, '#231c2e') + dot(60, 56, 14, '#f2c774') + shape('M56 70h8l36 110H20z', '#3b3450') + rect(44, 110, 32, 4, '#8f87a8') + rect(34, 140, 52, 4, '#8f87a8'),
  boat: rect(0, 0, 120, 180, '#7a5836') + rect(44, 80, 36, 28, '#eadbc0') + shape('M20 108h80l-12 22H32z', '#2a1c12') + shape('M0 140q30-14 60 0t60 0v40H0z', '#3c2a1a'),
  tree: rect(0, 0, 120, 180, '#1f3128') + dot(60, 70, 36, '#4d6b3c') + rect(55, 100, 10, 60, '#2e1f14') + dot(48, 62, 6, '#b5483c') + dot(74, 80, 6, '#b5483c'),
  hill: rect(0, 0, 120, 180, '#2c2340') + shape('M0 150L45 78l30 40 20-22 25 34v50H0z', '#544672') + dot(88, 40, 12, '#e8e2d6'),
};
const FRAME_PICTURE = rect(0, 0, 320, 180, '#131722') + rect(30, 50, 260, 78, '#3d2f42') + [52, 104, 156, 208].map((x) => rect(x, 66, 36, 30, '#f2c774')).join('') + dot(174, 81, 8, '#3d2f42') + rect(0, 128, 320, 52, '#0b0d14') + rect(0, 146, 320, 3, '#4a4f6a') + rect(0, 162, 320, 3, '#4a4f6a');

/** The picture at an artwork address of these titles; null for any other. */
export function matchArtwork(path) {
  const m = /^\/api\/manage\/artwork\/([^/]+)\/(poster|backdrop)$/.exec(path);
  if (!m) return null;
  const [, id, kind] = m;
  const film = FILMS.find((f) => `c${f.tmdbId}` === id);
  if (film) return svg(120, 180, POSTERS[film.art]);
  const t = titles.get(id);
  if (!t) return null;
  // without a match its pictures are the file's frame, as a matched one's backdrop may be
  if (t.art === 'frame' || (kind === 'backdrop' && t.frame)) return svg(320, 180, FRAME_PICTURE);
  return svg(120, 180, POSTERS[t.art]);
}
