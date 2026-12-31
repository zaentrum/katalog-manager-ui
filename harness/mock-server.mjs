// Stands in for katalog-manager's GraphQL, as much of it as the rules tab
// and the catalog's list read: the report of the titles that break the
// pipeline's rules, the re-encode queue they are reworked through, and the
// settings and sweep the queue's pace is read from; and the catalog's titles,
// a page at a time, with what each has on disk, and its libraries. Every
// title is made up: this repo is public.
//
// The page's ?mock= picks the state it answers from (a cookie the dev proxy
// passes on):
//   (none)      movies and episodes over the caps, a few in the queue
//   empty       every title follows the rules
//   never       the titles were never checked
//   checking    a check is running
//   first-check the first check of an install that never checked is running
//   unreported  the transcoder never reported its rules: its caps are not checked
//   unreported-packager  the packager never reported: surround and image subtitles are not checked
//   unreported-both      neither worker reported
//   old         a katalog-manager without the report, the views of titles, a title's status, nor libraries: graph-gophers' validation errors
//   noother     a catalog that holds nothing but movies and series
//   noviews     a katalog-manager with the fields' sources and without the views
//   longseries  the series s1 has 450 episodes
//   nolibraries a catalog that has no libraries yet
//   down        katalog-manager answers 502
//   delete      library.originals deletes an original once its new version is complete
//   stepsdown   the failed processing steps can't be read (502), the rest answers
//   listsdown   the scans, the settings and the titles can't be read (502)
//   episodesdown  a series' episodes can't be read (502)
//   noplaces    a katalog-manager that does not say a file's storage and the path within it,
//               nor what is in it
//   manytracks  a title's files with eleven sound tracks and thirty subtitles
//   norecord    a title's files the library has no record of
//   storages…   the storages titles are kept on (storages.mjs)
//   onecheck… viewers  the matches to check (checks.mjs, matches.mjs)
// Every state but empty and never has failed processing steps.
// GET /api/portal/launchpad answers made-up spaces and tiles, for the top
// bar's search; 502 in the state down.
// GET /api/manage/compliance.csv answers the same report as a CSV, and
// GET /api/manage/titles.csv the titles its parameters keep. It keeps the
// queue in memory; restart it for the seeded state.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { GAPS_CSV_PARAMETERS, gapsAnswer, gapsCsv } from './gaps.mjs';
import { storagesAnswer } from './storages.mjs';
import { matchAnswer, matchArtwork } from './matches.mjs';
import { checkAnswer } from './checks.mjs';

// MOCK_PORT=0 takes a free port, which the line it logs names (the tests)
const PORT = process.env.MOCK_PORT ? Number(process.env.MOCK_PORT) : 8793;
const GiB = 1024 ** 3;
const GB = 1e9;

// a seeded generator: the same library at every start
let seed = 20261026;
const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const between = (a, b) => a + rand() * (b - a);
const round1 = (n) => Math.round(n * 10) / 10;
const fmt = (n) => n.toLocaleString('en-US');
// sizes and bit rates as the server writes them in its sentences: decimal,
// one decimal and no trailing zero, a no-break space before the unit
const NB = '\u00a0';
const gb = (bytes) => `${round1(bytes / GB)}${NB}GB`;
const mbps = (n) => `${round1(n)}${NB}Mbit/s`;
// "a and b", "a, b and c"
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

// the rules the workers report, in words, the raw config under details; the
// findings read their limits from here
const CAPS = { movie: { 1080: 8, 2160: 14 }, episode: { 1080: 6, 2160: 8 } };
const SIZE_CAP = 15 * GiB;
const reported = (key, label, value, detail = null) => ({ key, label, value, detail });
const TRANSCODER = {
  worker: 'transcoder',
  version: '0.9.0',
  rules: [
    reported('caps.movie1080Mbps', 'Video bit rate, 1080p movies', `at most ${mbps(CAPS.movie[1080])}`),
    reported('caps.movie2160Mbps', 'Video bit rate, 2160p movies', `at most ${mbps(CAPS.movie[2160])}`),
    reported('caps.movieMaxGiB', 'File size, movies', `at most ${gb(SIZE_CAP)} (15${NB}GiB)`),
    reported('caps.episode1080Mbps', 'Video bit rate, 1080p episodes', `at most ${mbps(CAPS.episode[1080])}`),
    reported('caps.episode2160Mbps', 'Video bit rate, 2160p episodes', `at most ${mbps(CAPS.episode[2160])}`),
    reported('bucket2160.minHeight', '2160p from a height of', '2,000 pixels'),
    reported('bucket2160.minWidth', '2160p from a width of', '3,200 pixels'),
    reported('encoder.codec', 'Encoder', 'hevc_nvenc'),
    reported('encoder.preset', 'Encoder preset', 'p5'),
    reported('encoder.cq', 'Constant quality', '23'),
    reported('encoder.maxrate1080Mbps', 'Encode bit rate, 1080p', 'up to the caps above'),
    reported('encoder.maxrate2160Mbps', 'Encode bit rate, 2160p', 'up to the caps above'),
    reported('ladder', 'Renditions', 'one, at the original’s size, in HEVC', 'source:hevc'),
    reported('extraLadder', 'Renditions of extras', 'one, at the original’s size, in HEVC', 'source:hevc'),
  ],
};
const PACKAGER = {
  worker: 'packager',
  version: '0.7.2',
  rules: [
    reported('surroundAudio', 'Surround track', `5.1 E-AC-3, 448${NB}kbit/s`),
    reported('stereoBitrate', 'Stereo track', `192${NB}kbit/s`),
    reported('imageSubtitles', 'Image subtitles kept', 'PGS, VobSub'),
  ],
};
const hoursAgo = (h) => new Date(Date.now() - h * 3600_000).toISOString();
const reportedAt = { transcoder: hoursAgo(3.2), packager: hoursAgo(3.1) };
let evaluatedAt = hoursAgo(1.4);
let checkUntil = 0;

// the findings in the server's words: the reason, with the limit read from
// the rules above; a tool's output or a codec's id is the detail, never in
// the sentence
const pick = (xs) => xs[Math.floor(rand() * xs.length)];
const LANGUAGES = ['German', 'French', 'Italian', 'Japanese', 'Spanish', 'Portuguese (Brazil)', 'Chinese (Simplified)'];
const finding = {
  // measured from the package's bit rate, or, where it gives none, from its
  // size and length (estimated): "about"
  bitrate: (mbit, cap, h, kind, estimated) => {
    const about = estimated ? 'about ' : '';
    return {
      rule: 'OVER_BITRATE_CAP',
      text: `The video runs at ${about}${mbps(mbit)}, above the ${mbps(cap)} the transcoder allows for a ${h}p ${kind}.`,
      measured: `${about}${mbps(mbit)}`,
      limit: mbps(cap),
      detail: null,
    };
  },
  size: () => ({
    rule: 'OVER_SIZE_CAP',
    text: `The original is larger than the ${gb(SIZE_CAP)} the transcoder allows for a movie, and the package copied its video.`,
    measured: null,
    limit: gb(SIZE_CAP),
    detail: null,
  }),
  hevc: () => ({
    rule: 'VIDEO_NOT_HEVC',
    text: 'The video is H.264, and the transcoder makes every video HEVC.',
    measured: 'H.264',
    limit: 'HEVC',
    detail: 'avc1.640028',
  }),
  surround: () => {
    const channels = pick([6, 8]);
    return {
      rule: 'NO_SURROUND',
      text: `The package has 2 audio channels, and the original has ${channels}. The 5.1 E-AC-3 track the packager makes is missing.`,
      measured: '2 channels',
      limit: '5.1 E-AC-3',
      detail: null,
    };
  },
  images: (n) => {
    const langs = [...LANGUAGES].sort(() => rand() - 0.5).slice(0, n);
    return {
      rule: 'IMAGE_SUBTITLES_MISSING',
      text: `The original’s PGS subtitles in ${list(langs)} are missing from the package. The packager keeps PGS subtitles.`,
      measured: langs.join(', '),
      limit: 'PGS, VobSub',
      detail: null,
    };
  },
  unpackaged: () => ({
    rule: 'NOT_PACKAGED',
    text: pick([
      'It has no package, and none is being made.',
      'It was taken in without a package and plays from its original.',
      'Its transcode and packaging finished, and no package is recorded.',
    ]),
    measured: null,
    limit: null,
    detail: null,
  }),
  // what failed, and, where processing it again can't help, why (BLOCKED)
  failed: () => {
    const [text, detail, blocked] = pick([
      ['The transcoder failed.', 'ffmpeg exited 1', null],
      ['The packager failed, and tries again by itself.', 'shaka-packager exited 1', null],
      ['The transcoder left it as it is: Dolby Vision profile 7 needs a tone-mapping encode.', null, 'dv7'],
      ['The transcoder left it as it is: it can’t tone-map Dolby Vision profile 5.', null, 'dv5'],
      ['The packager skipped it: the original has no video.', null, 'noVideo'],
    ]);
    return { finding: { rule: 'PACKAGING_FAILED', text, measured: null, limit: null, detail }, blocked };
  },
};

// what a title takes at most under a cap: its video at the cap and a 5.1
// track, a movie within the size cap too
const atMost = (minutes, capMbit, sizeCap = Infinity) => Math.min(sizeCap, (minutes * 60 * (capMbit + 0.64) * 1e6) / 8);
// a file's video bit rate, from its size and the title's length
const mbitOf = (bytes, minutes) => round1((bytes * 8) / (minutes * 60) / 1e6);
// a file of a video bit rate, for the title's length
const bytesOf = (mbit, minutes) => (mbit * 1e6 * minutes * 60) / 8;

// the frames of each height: 2160p from a height of 2,000 or a width of 3,200
const FRAMES = { 2160: ['3840×2160', '3840×1600', '3840×2076'], 1080: ['1920×1080', '1920×800', '1920×1040'] };
const ORIGINAL_AUDIO = ['7.1 TrueHD', '5.1 DTS-HD MA', '7.1 DTS-HD MA', '5.1 AC-3'];
const PACKAGE_AUDIO = '5.1 E-AC-3 + 2.0 AAC';

// a title's measures: the video of its package, else of its original, and
// the caps of its kind and height
function measures(row, { h, codec, mbit, estimated = false, minutes, frame = pick(FRAMES[h]) }) {
  const kind = row.kind === 'MOVIE' ? 'movie' : 'episode';
  return Object.assign(row, {
    resolution: frame,
    videoCodec: codec,
    videoBitrate: mbit * 1e6,
    videoBitrateEstimated: estimated,
    bitrateCap: CAPS[kind][h] * 1e6,
    sizeCap: row.kind === 'MOVIE' ? SIZE_CAP : null,
    durationSeconds: Math.round(minutes * 60),
    originalAudio: pick(ORIGINAL_AUDIO),
  });
}

const FIRST = ['Vell', 'Quill', 'Okker', 'Bran', 'Mirr', 'Tars', 'Kest', 'Arv', 'Salt', 'Wen', 'Ferr', 'Ils', 'Dun', 'Calv',
  'Orr', 'Thorn', 'Lund', 'Bram', 'Cair', 'Gald', 'Hesk', 'Jorr', 'Nesb', 'Oss', 'Rudd', 'Skel', 'Tyv'];
const LAST = ['mar Station', 'mere', 'holm', 'nock Line', 'in Falls', 'by Road', 'rel Yard', 'o North', 'march', 'low Hill',
  'owind', 'by Crossing', 'morrow', 'adine'];

function movies() {
  const names = new Set();
  while (names.size < 230) names.add(FIRST[Math.floor(rand() * FIRST.length)] + LAST[Math.floor(rand() * LAST.length)]);
  return [...names].map((title, i) => {
    const minutes = between(88, 165);
    const p = rand();
    const row = { itemId: `m${String(i + 1).padStart(3, '0')}`, title, year: 1968 + Math.floor(rand() * 58), kind: 'MOVIE',
      seriesId: null, seriesTitle: null, season: null, episode: null, findings: [], originalBytes: 0, packageBytes: null,
      estimatedBytes: null, queue: null, packageAudio: PACKAGE_AUDIO };
    if (p < 0.45) {
      // a near-copy of a 4K remux
      const estimated = rand() < 0.3;
      row.originalBytes = between(42, 78) * GiB;
      row.packageBytes = row.originalBytes * between(0.9, 0.98);
      const mbit = mbitOf(row.packageBytes, minutes);
      measures(row, { h: 2160, codec: 'HEVC', mbit, estimated, minutes });
      row.findings = [finding.bitrate(mbit, CAPS.movie[2160], 2160, 'movie', estimated), finding.size()];
      row.estimatedBytes = atMost(minutes, CAPS.movie[2160], SIZE_CAP);
    } else if (p < 0.65) {
      // a near-copy of a 1080p remux, some of them H.264
      const estimated = rand() < 0.3;
      row.originalBytes = between(11, 36) * GiB;
      row.packageBytes = row.originalBytes * between(0.9, 0.98);
      const mbit = mbitOf(row.packageBytes, minutes);
      const h264 = rand() < 0.5;
      measures(row, { h: 1080, codec: h264 ? 'H.264' : 'HEVC', mbit, estimated, minutes });
      row.findings = [finding.bitrate(mbit, CAPS.movie[1080], 1080, 'movie', estimated)];
      if (row.packageBytes > SIZE_CAP) row.findings.push(finding.size());
      if (h264) row.findings.push(finding.hevc());
      row.estimatedBytes = atMost(minutes, CAPS.movie[1080], SIZE_CAP);
    } else if (p < 0.85) {
      // within the caps, the packager's tracks missing: stereo only, or the
      // original's image subtitles
      const h = rand() < 0.4 ? 2160 : 1080;
      const mbit = round1(CAPS.movie[h] * between(0.5, 0.95));
      row.originalBytes = bytesOf(mbit, minutes) * between(1.6, 3);
      row.packageBytes = bytesOf(mbit, minutes) + 0.4 * GiB;
      measures(row, { h, codec: 'HEVC', mbit, minutes });
      if (p < 0.77) {
        row.findings = [finding.surround()];
        row.packageAudio = '2.0 AAC';
      } else {
        row.findings = [finding.images(1 + Math.floor(rand() * 3))];
        if (rand() < 0.4) {
          row.findings.unshift(finding.surround());
          row.packageAudio = '2.0 AAC';
        }
      }
    } else if (p < 0.92) {
      // H.264 within the caps
      const mbit = round1(CAPS.movie[1080] * between(0.5, 0.95));
      row.originalBytes = bytesOf(mbit, minutes) * between(1.05, 1.2);
      row.packageBytes = bytesOf(mbit, minutes) + 0.4 * GiB;
      measures(row, { h: 1080, codec: 'H.264', mbit, minutes });
      row.findings = [finding.hevc()];
      row.estimatedBytes = row.packageBytes * between(0.5, 0.7);
    } else {
      // no package: the original's measures
      const h = rand() < 0.5 ? 2160 : 1080;
      row.originalBytes = between(8, 60) * GiB;
      row.packageAudio = null;
      measures(row, { h, codec: h === 2160 ? 'HEVC' : 'H.264', mbit: mbitOf(row.originalBytes, minutes), minutes });
      if (p < 0.97) {
        row.findings = [finding.unpackaged()];
        row.estimatedBytes = atMost(minutes, CAPS.movie[h], SIZE_CAP);
      } else {
        const failed = finding.failed();
        row.findings = [failed.finding];
        row.blocked = failed.blocked;
        row.estimatedBytes = atMost(minutes, CAPS.movie[h], SIZE_CAP);
      }
    }
    return row;
  });
}

const SERIES = [
  { id: 's1', title: 'Pellam Bay', seasons: 2, episodes: 8, uhd: true },
  { id: 's2', title: 'Halvord', seasons: 3, episodes: 6, uhd: false },
  { id: 's3', title: 'The Ressel Line', seasons: 1, episodes: 10, uhd: true },
  { id: 's4', title: 'Galdmere', seasons: 2, episodes: 9, uhd: false },
];

// The series' episodes as the catalog holds them: in seasons, s3 with two
// specials and one without a season, s4 with none.
const STATES = ['DONE', 'FAILED', 'RUNNING', 'WAITING', 'DONE', 'PARTLY_FAILED', 'NOT_APPLICABLE', 'FILE_GONE', 'WAITING', 'DONE'];
function episodesOf(x, scenario) {
  if (x.id === 's4') return [];
  const count = scenario === 'longseries' && x.id === 's1' ? 450 : x.episodes;
  const row = (k, id, title, seasonNumber, episodeNumber, catalogStatus) => ({
    id, title, seasonNumber, episodeNumber, runtimeMin: 40 + (k % 17), backdropUrl: `/api/manage/artwork/${id}/backdrop`,
    catalogStatus, ready: k % 3 === 0 || catalogStatus === 'DONE', fileGone: catalogStatus === 'FILE_GONE',
  });
  const out = Array.from({ length: count }, (_, k) =>
    row(k, `${x.id}e${k}`, `Episode ${k + 1}`, 1 + (k % x.seasons), 1 + Math.floor(k / x.seasons), STATES[k % STATES.length]));
  if (x.id === 's3') {
    out.push(row(0, 's3sp1', 'Before the Line', 0, 1, 'DONE'), row(3, 's3sp2', 'After the Line', 0, 2, 'DONE'), row(1, 's3x', 'Unplaced', null, null, 'DONE'));
  }
  return out;
}
// the order a series' episodes are listed in: by season and number, those
// without a season after the numbered ones, the specials last
function listed(rows) {
  const rank = (e) => (e.seasonNumber === 0 ? 1e9 : e.seasonNumber ?? 1e8);
  return [...rows].sort((a, b) => rank(a) - rank(b) || (a.episodeNumber ?? 1e9) - (b.episodeNumber ?? 1e9));
}
// a series' status follows its episodes, and its numbers are theirs
const WORST_FIRST = ['FAILED', 'PARTLY_FAILED', 'FILE_GONE', 'RUNNING', 'WAITING', 'DONE', 'NOT_APPLICABLE'];
function numbersOf(x, scenario) {
  const all = episodesOf(x, scenario);
  return {
    catalogStatus: all.length ? WORST_FIRST.find((st) => all.some((e) => e.catalogStatus === st)) : 'WAITING',
    seasonCount: new Set(all.map((e) => e.seasonNumber).filter((n) => n >= 1)).size,
    episodeCount: all.length,
    readyEpisodeCount: all.filter((e) => e.ready).length,
    goneEpisodeCount: all.filter((e) => e.fileGone).length,
    episodeBytes: all.length ? all.length * 1.5 * GiB : null,
  };
}
// what is neither a movie nor a series, nor part of one
const OTHERS = [
  { id: 'o1', type: 'album', title: 'Harbour Songs', year: 2016 },
  { id: 'o2', type: 'track', title: 'Low Water', year: 2016 },
  { id: 'o3', type: 'episode', title: 'A Pilot of No Series', year: 2012 },
];

function episodes() {
  const rows = [];
  for (const s of SERIES) {
    // a series' episodes share their frame
    const frame = FRAMES[s.uhd ? 2160 : 1080][0];
    for (let season = 1; season <= s.seasons; season++) {
      for (let episode = 1; episode <= s.episodes; episode++) {
        if (rand() < 0.2) continue; // within the rules
        const minutes = between(42, 58);
        const original = (s.uhd ? between(6, 13) : between(2.2, 6)) * GiB;
        const pkg = original * between(0.9, 0.98);
        const h = s.uhd ? 2160 : 1080;
        const cap = CAPS.episode[h];
        const mbit = mbitOf(pkg, minutes);
        const row = { itemId: `${s.id}e${season}${String(episode).padStart(2, '0')}`, title: `Chapter ${episode}`, year: null,
          kind: 'EPISODE', seriesId: s.id, seriesTitle: s.title, season, episode,
          findings: [finding.bitrate(mbit, cap, h, 'episode', false)],
          originalBytes: original, packageBytes: pkg, estimatedBytes: atMost(minutes, cap), queue: null, packageAudio: PACKAGE_AUDIO };
        measures(row, { h, codec: 'HEVC', mbit, minutes, frame });
        if (!s.uhd && rand() < 0.3) {
          row.findings.push(finding.surround());
          row.packageAudio = '2.0 AAC';
        }
        rows.push(row);
      }
    }
  }
  return rows;
}

const library = [...movies(), ...episodes()].map((r) => ({ ...r, queueReason: null, queueDetail: null, blocked: r.blocked ?? null, evaluatedAt }));
const byPackage = library.filter((r) => r.kind === 'MOVIE' && r.packageBytes).sort((a, b) => b.packageBytes - a.packageBytes);

// why processing a title again can't help, so the queue doesn't take it,
// as the server says it: of one title (its reworkBlocked, a clause), of all
// of them, and of some among others
const BLOCKED = {
  deleted: {
    one: 'its original was deleted after packaging',
    all: 'their originals were deleted after packaging',
    some: (n) => (n === 1 ? 'the original of 1 was deleted after packaging' : `the originals of ${fmt(n)} were deleted after packaging`),
  },
  noFile: { one: 'it has no file', all: 'they have no file', some: (n) => `${fmt(n)} ${n === 1 ? 'has' : 'have'} no file` },
  disc: { one: 'its file is a disc image', all: 'their files are disc images', some: (n) => (n === 1 ? '1 is a disc image' : `${fmt(n)} are disc images`) },
  noVideo: { one: 'its original has no video', all: 'their originals have no video', some: (n) => `${fmt(n)} ${n === 1 ? 'has' : 'have'} no video` },
  dv7: {
    one: 'its video is Dolby Vision profile 7, which needs a tone-mapping encode',
    all: 'their video is Dolby Vision profile 7, which needs a tone-mapping encode',
    some: (n) => `${fmt(n)} ${n === 1 ? 'is' : 'are'} Dolby Vision profile 7`,
  },
  dv5: {
    one: 'its video is Dolby Vision profile 5, which the transcoder can’t tone-map',
    all: 'their video is Dolby Vision profile 5, which the transcoder can’t tone-map',
    some: (n) => `${fmt(n)} ${n === 1 ? 'is' : 'are'} Dolby Vision profile 5`,
  },
  unknown: { one: 'it is not in the catalog', all: 'they are not in the catalog', some: (n) => `${fmt(n)} ${n === 1 ? 'is' : 'are'} not in the catalog` },
};
// a few movies the queue doesn't take besides those whose packaging was
// refused (the second biggest package among them, so the list shows one at
// the top), one of them a disc image whose packaging failed
byPackage[1].blocked = 'deleted';
byPackage[6].blocked = 'deleted';
byPackage[15].blocked = 'noFile';
const disc = library.find((r) => r.kind === 'MOVIE' && !r.blocked && r.findings.some((f) => f.rule === 'PACKAGING_FAILED'));
if (disc) {
  disc.blocked = 'disc';
  disc.findings = [{ rule: 'PACKAGING_FAILED', text: 'Its file is a disc image, which the transcoder doesn’t encode.', measured: null, limit: null, detail: null }];
}

// a few titles in the queue already, each with what it waits for
const WAITING = 'It is waiting for the transcoder.';
for (const [i, q, why] of [
  [3, 'sent', 'The transcoder is working on it.'],
  [5, 'queued', WAITING],
  [8, 'queued', WAITING],
  [12, 'queued', WAITING],
  [31, 'done', null],
  [240, 'sent', 'It is waiting for the packager.'],
]) {
  if (library[i] && !library[i].blocked) Object.assign(library[i], { queue: q, queueReason: why });
}
// and one whose processing failed: the reason, and the tool's output for
// under details
const h264 = byPackage.find((r) => !r.queue && !r.blocked && r.findings.some((f) => f.rule === 'VIDEO_NOT_HEVC'));
Object.assign(h264, { queue: 'failed', queueReason: 'The transcoder failed.', queueDetail: 'ffmpeg exited 1' });
// a title processing again can't help says why, and has no estimate
for (const r of library) {
  r.reworkBlocked = r.blocked ? BLOCKED[r.blocked].one : null;
  if (r.blocked) r.estimatedBytes = null;
}

// The catalog's items as katalog-manager lists them: the series, their
// episodes and the movies of the report, and an episode the file of the
// series' first covers, after it, each with what it has on disk. A title
// whose original was deleted after packaging has its package alone; the
// covered episode has no sizes of its own, and an original while its holder
// has one; a series has no file of its own, and nothing said of one (null),
// which the has-original filter, either way, leaves out.
const statusOf = (r) =>
  r.findings.some((f) => f.rule === 'PACKAGING_FAILED') ? 'failed' : r.packageBytes ? 'complete' : 'pending';
const itemOf = (r) => {
  const retired = r.blocked === 'deleted';
  return { id: r.itemId, type: r.kind === 'MOVIE' ? 'movie' : 'episode', title: r.title, year: r.year,
    isPackaged: !!r.packageBytes && r.videoCodec === 'HEVC', status: statusOf(r), hasOriginal: !retired,
    originalBytes: retired ? null : Math.round(r.originalBytes), packageBytes: r.packageBytes ? Math.round(r.packageBytes) : null };
};
const [holder, ...episodeItems] = library.filter((r) => r.kind === 'EPISODE').map(itemOf);
const catalog = [
  ...SERIES.map((s, i) => ({ id: s.id, type: 'series', title: s.title, year: 2014 + 3 * i, isPackaged: true, status: 'complete',
    hasOriginal: null, originalBytes: null, packageBytes: null })),
  // a title with one word of 52 characters, that cannot break at a space
  { id: 'm900', type: 'movie', title: 'Unbroken'.padEnd(52, 'x'), year: 2011, isPackaged: true, status: 'complete',
    hasOriginal: true, originalBytes: 9 * GiB, packageBytes: 6 * GiB },
  holder,
  { id: `${holder.id}x`, type: 'episode', title: `${holder.title}, Part Two`, year: null, isPackaged: false, status: 'complete',
    hasOriginal: holder.hasOriginal, originalBytes: null, packageBytes: null },
  ...episodeItems,
  ...library.filter((r) => r.kind === 'MOVIE').map(itemOf),
  ...OTHERS.map((o) => ({ ...o, isPackaged: false, status: 'complete', hasOriginal: o.type === 'album' ? null : true,
    originalBytes: o.type === 'album' ? null : 2 * GiB, packageBytes: null })),
];
// what titles says of each besides: its genre, its library by its kind, its
// match (an episode's is its series'), when the catalog first listed it, and
// now and then a file that is gone
const newest = Date.now() - 3600_000;
catalog.forEach((r, i) => {
  const series = r.type === 'episode' ? r.id.slice(0, 2) : r.id;
  Object.assign(r, {
    genre: i % 3 === 0 ? 'Drama' : i % 7 === 0 ? 'Mystery' : null,
    library: r.type === 'movie' ? 'movies' : 'shows',
    match: series === 's2' || (r.type === 'movie' && i % 17 === 5) ? 'NOT_MATCHED' : 'MATCHED',
    createdAt: newest - i * 5 * 3600_000,
    missing: r.type === 'movie' && i % 29 === 11,
  });
});

// the status a title's own pipeline and file give it
const catalogStatusOf = (r) =>
  r.status === 'failed' ? 'FAILED' : r.missing ? 'FILE_GONE' : r.status === 'complete' ? 'DONE' : 'WAITING';
// the items of a view: the movies, the series, or everything that is neither
// and belongs to no series
const inView = (r, view) =>
  !view || (view === 'MOVIES' ? r.type === 'movie' : view === 'SERIES' ? r.type === 'series'
    : r.type !== 'movie' && r.type !== 'series' && !SERIES.some((x) => r.id.startsWith(`${x.id}e`)));

// the items the filters of titles pick
function picked(vars) {
  const search = (vars.search ?? '').trim().toLowerCase();
  return catalog
    .filter((r) => inView(r, vars.view))
    .filter((r) => vars.view !== 'OTHER' || vars.scenario !== 'noother')
    .filter((r) => !vars.type || r.type === vars.type)
    .filter((r) => !vars.genre || r.genre === vars.genre)
    .filter((r) => vars.year == null || r.year === vars.year)
    .filter((r) => !search || r.title.toLowerCase().includes(search))
    .filter((r) => vars.hasOriginal == null || r.hasOriginal === vars.hasOriginal)
    .filter((r) => vars.missing == null || r.missing === vars.missing)
    .filter((r) => !vars.library || r.library === vars.library)
    .filter((r) => !vars.match || r.match === vars.match)
    // no list of a series is read here, so every number is unknown
    .filter((r) => !vars.gaps || vars.gaps === 'UNKNOWN');
}

// ---- titles, a page of items counted and sorted (katalog-manager's titles)

// one on a schedule, one watched whose folders can't be
const inHours = (h) => new Date(Date.now() + h * 3_600_000).toISOString();
const LIBRARIES = [
  { id: 'movies', name: 'Movies', scanMode: 'SCHEDULE', scanInterval: 360, nextScan: inHours(5), watching: 'OFF', watchingNote: null },
  { id: 'shows', name: 'Shows', scanMode: 'WATCH', scanInterval: 60, nextScan: inHours(26), watching: 'UNAVAILABLE', watchingNote: 'the folder reports no changes to the catalog' },
];
const GENRES = ['Drama', 'Mystery'];
// ?mock=nolibraries: a catalog that has none yet
const librariesOf = (scenario) => (scenario === 'nolibraries' || scenario === 'empty' ? [] : LIBRARIES);
const libraryName = (id) => LIBRARIES.find((l) => l.id === id)?.name ?? null;

// ---- scans, every scan of every library (katalog-manager's scans; an older one
// has only the newest scan jobs, without a library or what a scan changed)

const minutesAgo = (min) => new Date(Date.now() - min * 60_000).toISOString();
const scanRow = (id, minutes, library, trigger, startedBy, counts, more = {}) => {
  const [added, changed, gone, passedOver, seconds] = counts;
  return {
    id, status: 'done', startedAt: minutesAgo(minutes), errorMessage: null, library, scope: trigger === 'WATCH' ? 'CHANGES' : 'FULL',
    trigger, startedBy, added, changed, gone, passedOver, seconds, ...more,
  };
};
// one running, one failed, one with the widest counts, then five days of the
// schedule's, every third one with something to say
const SCANS = [
  scanRow('s001', 2, 'movies', 'SCHEDULE', 'the schedule', [3, 0, 0, 12, null], { status: 'running' }),
  scanRow('s002', 20, 'shows', 'ADMIN', 'demo admin', [0, 0, 0, 0, 2], { status: 'failed', errorMessage: 'reading /library/shows: permission denied' }),
  scanRow('s003', 90, 'movies', 'SCHEDULE', 'the catalog, after it started', [123456, 654321, 98765, 1234567, 74040]),
  scanRow('s004', 95, 'shows', 'WATCH', 'a file change', [1, 0, 0, 0, 4]),
  ...Array.from({ length: 116 }, (_, i) => {
    const counts = i % 3 ? [0, 0, 0, 0] : [i % 5, i % 7, i % 2, i % 4];
    return scanRow(`s${String(i + 5).padStart(3, '0')}`, 160 + 60 * i, i % 2 ? 'movies' : 'shows', 'SCHEDULE', 'the schedule', [...counts, 30 + ((i * 37) % 300)]);
  }),
];
const tookText = (s) => (s == null ? null : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min`);
// what a scan is sorted by, when by default; a switch, so that no function is
// looked up by a name a request gives
function scanSortValue(sort, s) {
  switch (sort) {
    case 'ADDED': return s.added;
    case 'CHANGED': return s.changed;
    case 'GONE': return s.gone;
    case 'PASSED': return s.passedOver;
    case 'TOOK': return s.seconds;
    default: return Date.parse(s.startedAt);
  }
}
const scanOut = ({ library, trigger, seconds, ...s }) => ({ ...s, library: { id: library, name: libraryName(library) }, took: tookText(seconds) });

function scansPage(vars, scenario) {
  const value = (s) => scanSortValue(vars.sort, s);
  const dir = (vars.descending ?? true) ? -1 : 1;
  const rows = (scenario === 'empty' || scenario === 'nolibraries' ? [] : SCANS)
    .filter((s) => !vars.library || s.library === vars.library)
    .filter((s) => !vars.by || s.trigger === vars.by)
    .filter((s) => !vars.state || s.status === vars.state.toLowerCase())
    .filter((s) => !vars.changes || s.added + s.changed + s.gone + s.passedOver > 0)
    // a scan without the value comes last either way
    .sort((a, b) => (value(a) == null || value(b) == null ? (value(a) == null) - (value(b) == null) : dir * (value(a) - value(b))) || a.id.localeCompare(b.id));
  const of = JSON.stringify([vars.library, vars.by, vars.state, vars.changes, vars.sort, vars.descending].map((v) => v ?? null));
  let from = 0;
  if (vars.after) {
    const [asked, id] = JSON.parse(Buffer.from(String(vars.after), 'base64url').toString());
    if (asked !== of) return { refused: { message: 'after is a cursor of another order', extensions: { code: 'BAD_CURSOR' } } };
    from = rows.findIndex((r) => r.id === id) + 1;
  }
  const first = vars.first >= 1 && vars.first <= 200 ? vars.first : 50;
  const page = rows.slice(from, from + first);
  return {
    total: rows.length,
    nextCursor: from + first < rows.length ? Buffer.from(JSON.stringify([of, page.at(-1).id])).toString('base64url') : null,
    rows: page.map(scanOut),
  };
}

// a scan of the library: the one that runs is the answer, else one starts and
// ends a while later
function scanOf(library) {
  const running = SCANS.find((s) => s.library === library && s.status === 'running');
  if (running) return { id: running.id };
  const scan = scanRow(`s${String(SCANS.length + 1).padStart(3, '0')}`, 0, library, 'ADMIN', 'demo admin', [0, 0, 0, 0, null], { status: 'running' });
  SCANS.push(scan);
  setTimeout(() => Object.assign(scan, { status: 'done', seconds: 6 }), 6000).unref();
  return { id: scan.id };
}

// what a row is ordered by: a switch, as the name comes from the request
function orderValue(sort, r) {
  const series = () => numbersOf(SERIES.find((x) => x.id === r.id) ?? { id: 's4' });
  switch (sort) {
    case 'TITLE':
      return r.title.toLowerCase();
    case 'YEAR':
      return r.year;
    case 'ORIGINAL_SIZE':
      return r.originalBytes;
    case 'PACKAGE_SIZE':
      return r.packageBytes;
    case 'SEASONS':
      return series().seasonCount;
    case 'EPISODES':
      return series().episodeCount;
    case 'READY_EPISODES':
      return series().readyEpisodeCount;
    case 'GONE_EPISODES':
      return series().goneEpisodeCount;
    case 'EPISODES_SIZE':
      return series().episodeBytes;
    default:
      return r.createdAt;
  }
}
// a title without the value comes last either way
function ordered(rows, sort, descending) {
  const dir = descending ?? sort !== 'TITLE' ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = orderValue(sort, a);
    const y = orderValue(sort, b);
    const c = x == null || y == null ? (x == null) - (y == null) : dir * (typeof x === 'string' ? x.localeCompare(y) : x - y);
    return c || a.id.localeCompare(b.id);
  });
}

// the filters and the order a cursor belongs to
const questionOf = (vars) =>
  JSON.stringify([vars.view, vars.search, vars.type, vars.genre, vars.year, vars.hasOriginal, vars.missing, vars.library, vars.match, vars.sort, vars.descending].map((v) => v ?? null));

function titlesPage(vars, scenario) {
  if (vars.library && !librariesOf(scenario).length) return { refused: { message: 'the catalog has no libraries yet, so no title can be picked by one' } };
  const rows = scenario === 'empty' ? [] : ordered(picked({ ...vars, scenario }), vars.sort, vars.descending);
  let from = 0;
  if (vars.after) {
    const [of, id] = JSON.parse(Buffer.from(String(vars.after), 'base64url').toString());
    if (of !== questionOf(vars)) return { refused: { message: 'after is a cursor of other filters or another order: pass the nextCursor of a page of these', extensions: { code: 'BAD_CURSOR' } } };
    from = rows.findIndex((r) => r.id === id) + 1;
  }
  const first = vars.first >= 1 && vars.first <= 200 ? vars.first : 50;
  const page = rows.slice(from, from + first);
  return {
    total: rows.length,
    nextCursor: from + first < rows.length ? Buffer.from(JSON.stringify([questionOf(vars), page.at(-1).id])).toString('base64url') : null,
    rows: page.map((item) => {
      const { status, genre: _g, match, library, missing: _f, createdAt, ...r } = item;
      const x = SERIES.find((y) => y.id === r.id);
      return {
        ...r,
        posterUrl: null,
        overallStatus: { overallStatus: status },
        inLibrary: librariesOf(scenario).length ? { id: library, name: libraryName(library) } : null,
        // no match is had by an album, a track or an episode of no series
        match: OTHERS.some((o) => o.id === r.id) ? null : match,
        createdAt: new Date(createdAt).toISOString(),
        ...(x
          ? numbersOf(x, scenario)
          : { catalogStatus: catalogStatusOf(item), seasonCount: null, episodeCount: null, readyEpisodeCount: null, goneEpisodeCount: null, episodeBytes: null }),
      };
    }),
  };
}

// titles.csv: every title the filters match, in the order asked
const TITLE_PARAMETERS = ['view', 'search', 'type', 'genre', 'year', 'hasOriginal', 'missing', 'library', 'match', 'gaps', 'sort', 'descending'];
function titlesCsv(q) {
  const flag = (name) => (q.get(name) ? q.get(name) === 'true' : null);
  const vars = { view: q.get('view'), search: q.get('search'), type: q.get('type'), genre: q.get('genre'), year: q.get('year') ? Number(q.get('year')) : null,
    hasOriginal: flag('hasOriginal'), missing: flag('missing'), library: q.get('library'), match: q.get('match'), sort: q.get('sort') ?? 'ADDED',
    descending: flag('descending') };
  const lines = ordered(picked(vars), vars.sort, vars.descending).map((r) =>
    [text(r.title), r.type, r.year, libraryName(r.library), r.match, r.hasOriginal, r.originalBytes, r.packageBytes, r.isPackaged, r.status,
      new Date(r.createdAt).toISOString().replace(/\.\d+Z$/, 'Z'), r.id].map(cell).join(','),
  );
  return ['title,type,year,library,match,has_original,original_bytes,package_bytes,packaged,status,added,id', ...lines].join('\r\n') + '\r\n';
}

// a title as the server names it in its answers
const nameOf = (r) =>
  r.kind === 'EPISODE'
    ? `${r.seriesTitle} · S${String(r.season).padStart(2, '0')}E${String(r.episode).padStart(2, '0')} · ${r.title}`
    : `${r.title} (${r.year})`;

// What removing a title takes, as katalog-manager's removalPreview counts it
// (files and packages both asked for), made up for the titles the pages open.
// m002's original was retired: its package is its only copy. So are the
// packages of some episodes of s1 and of its first season, s1s1; s2 has none
// that is.
const SEASONS = [{ id: 's1s1', series: 's1', title: 'Season 1', episodes: 4 }];
const chapter = (season, k) => `Pellam Bay · S0${season}E0${k} · Chapter ${k}`;
const REMOVALS = {
  s1: { items: 11, seasons: 2, episodes: 8, files: 5, packages: 8, onlyCopies: [chapter(1, 1), chapter(1, 2), chapter(2, 3)],
    kept: ['media: media:/series/5c/5c81d0a4-2f6e-4b39-8c17-9d4e2a70b6f3/episodes/b2e4c917-6a0d-4f82-a35b-1c8d9e604a2f/versions/0d7f3b58-91c2-4a6e-bf04-72e5a8c13d96/original.mkv is a file of item s9e1 too, which is kept: it stays'] },
  s1s1: { items: 5, seasons: 1, episodes: 4, files: 2, packages: 4, onlyCopies: [chapter(1, 1), chapter(1, 2)] },
  s2: { items: 10, seasons: 3, episodes: 6, files: 6, packages: 6 },
  s4: { items: 3, seasons: 2, episodes: 0, files: 0, packages: 0 },
  m002: { files: 0, packages: 1, onlyCopies: ['Wenholm (1992)'] },
};
// the episodes added to a title while its dialog was open (mock-fail
// deleteItem=changed), and the titles a removal that stopped left in part
// (deleteItem=unfinished)
const added = new Map();
const stopped = new Set();
function removalOf(id) {
  const row = library.find((r) => r.itemId === id);
  const p = { items: 1, seasons: 0, episodes: row?.kind === 'EPISODE' ? 1 : 0, files: 1, packages: 1, onlyCopies: [], unlinked: [], kept: [],
    refused: null, ...REMOVALS[id] };
  const more = added.get(id) ?? 0;
  p.items += more;
  p.episodes += more;
  if (stopped.has(id)) {
    // half of the episodes are gone, with their files
    const gone = Math.ceil(p.episodes / 2);
    p.items -= gone;
    p.episodes -= gone;
    p.files = Math.max(p.files - gone, 0);
    p.packages = Math.max(p.packages - gone, 0);
    p.onlyCopies = p.onlyCopies.slice(2);
  }
  return p;
}
const refusal = (code, message) => ({ errors: [{ message, path: ['deleteItem'], extensions: { code } }] });

// deleteItem: the preview's counts for what was asked. mock-fail modes of its
// own: busy (CATALOG_BUSY), changed (an episode was added meanwhile),
// unfinished (REMOVAL_UNFINISHED), kept (done, with errors).
function removal(query, vars, scenario, mode) {
  // old: a katalog-manager without the preview has neither of these
  if (scenario === 'old' && /\b(expectedEpisodes|onlyCopies)\b/.test(query)) {
    return { errors: [{ message: 'Unknown argument "expectedEpisodes" on field "Mutation.deleteItem".' }] };
  }
  if (mode === 'busy') return refusal('CATALOG_BUSY', 'The catalog is busy. Nothing was changed. Try again.');
  if (mode === 'changed' && !added.has(vars.id)) added.set(vars.id, 1);
  const p = removalOf(vars.id);
  if (vars.n != null && vars.n !== p.episodes) {
    return refusal('EPISODES_CHANGED', `nothing was removed: ${vars.id} has ${p.episodes} episodes now, not the ${vars.n} expected`);
  }
  if (mode === 'unfinished' && !stopped.has(vars.id)) {
    const gone = Math.ceil(p.episodes / 2);
    stopped.add(vars.id);
    return refusal('REMOVAL_UNFINISHED', `${gone} of ${p.items} items were removed; stopped at Chapter 3 (${vars.id}e3): media: permission denied; ` +
      `gone: Chapter 1, Chapter 2; ${p.items - gone} left: Chapter 3, Chapter 4, and ${p.items - gone - 2} more; remove it again to finish`);
  }
  const kept = mode === 'kept';
  return {
    data: {
      deleteItem: {
        deleted: true, itemsRemoved: p.items,
        filesRemoved: vars.f ? Math.max(p.files - (kept ? 1 : 0), 0) : 0,
        packagesRemoved: vars.p ? p.packages : 0,
        errors: kept ? ['media: media:/movies/e4/e4a7b2c0-8d15-4f3a-9b62-0c5e7d918a44/versions/6f20c9d1-3b84-4e57-a0d9-58b1f4c27e03/original.mkv is a file of item m009 too, which is kept: it stays'] : [],
        onlyCopies: vars.p ? p.onlyCopies : [],
      },
    },
  };
}

const transcoderRules = new Set(['OVER_BITRATE_CAP', 'OVER_SIZE_CAP', 'VIDEO_NOT_HEVC']);
const packagerRules = new Set(['NO_SURROUND', 'IMAGE_SUBTITLES_MISSING']);
// every rule, as the summary lists them
const RULES = ['NOT_PACKAGED', 'PACKAGING_FAILED', 'OVER_BITRATE_CAP', 'OVER_SIZE_CAP', 'NO_SURROUND', 'IMAGE_SUBTITLES_MISSING', 'VIDEO_NOT_HEVC'];

// the workers that never reported, by scenario, and the rules that leaves
// unchecked: no title breaks them, and the summary says they aren't
// evaluated
const UNREPORTED = { unreported: ['transcoder'], 'unreported-packager': ['packager'], 'unreported-both': ['transcoder', 'packager'] };
const silent = (scenario, worker) => (UNREPORTED[scenario] ?? []).includes(worker);
function unchecked(scenario) {
  return new Set([...(silent(scenario, 'transcoder') ? transcoderRules : []), ...(silent(scenario, 'packager') ? packagerRules : [])]);
}

// what processing a title again does to it, from the rules it breaks
function outcomeOf(r) {
  if (r.blocked) return 'BLOCKED';
  const rules = new Set(r.findings.map((f) => f.rule));
  if (rules.has('NOT_PACKAGED')) return 'FIRST_PACKAGE';
  if ([...transcoderRules].some((x) => rules.has(x))) return 'REENCODE';
  if (rules.has('PACKAGING_FAILED')) return r.packageBytes ? 'REPACKAGE' : 'FIRST_PACKAGE';
  return 'REPACKAGE';
}

function titlesOf(scenario) {
  if (scenario === 'empty' || scenario === 'never' || scenario === 'first-check') return [];
  const off = unchecked(scenario);
  const rows = !off.size
    ? library
    : // as a catalog finds them while a worker hasn't reported: none of its
      // rules checked, and without the transcoder's, no caps and no estimate
      library
        .map((r) => ({
          ...r,
          ...(silent(scenario, 'transcoder') ? { estimatedBytes: null, bitrateCap: null, sizeCap: null } : {}),
          findings: r.findings.filter((f) => !off.has(f.rule)),
        }))
        .filter((r) => r.findings.length);
  return rows.map((r) => ({ ...r, outcome: outcomeOf(r) }));
}

// the titles of a kind and a search, the summary's; and of them those that
// break a rule asked for
function asked(vars, scenario) {
  const search = (vars.search ?? '').trim().toLowerCase();
  return titlesOf(scenario)
    .filter((r) => !vars.kind || r.kind === vars.kind)
    .filter((r) => !search || r.title.toLowerCase().includes(search) || (r.seriesTitle ?? '').toLowerCase().includes(search));
}
function matchingOf(titles, vars) {
  return titles.filter((r) => !vars.rules?.length || r.findings.some((f) => vars.rules.includes(f.rule)));
}

// the report's orders: the package, the original, the saving (the package
// less the most it takes after) and the bit rate, the biggest first; the
// title from A; what isn't known last, either way
const ORDER = {
  PACKAGE_SIZE: (r) => r.packageBytes || null,
  ORIGINAL_SIZE: (r) => r.originalBytes || null,
  SAVING: (r) => (!r.blocked && r.packageBytes && r.estimatedBytes && r.packageBytes > r.estimatedBytes ? r.packageBytes - r.estimatedBytes : null),
  VIDEO_BITRATE: (r) => r.videoBitrate || null,
  TITLE: (r) => nameOf(r).toLowerCase(),
};
function sorted(rows, sort, descending) {
  const key = ORDER[sort] ?? ORDER.PACKAGE_SIZE;
  const dir = descending === false ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = key(a);
    const y = key(b);
    const c = x == null || y == null ? (x == null) - (y == null) : dir * (typeof x === 'string' ? x.localeCompare(y) : x - y);
    return c || b.originalBytes - a.originalBytes || a.itemId.localeCompare(b.itemId);
  });
}

// the titles the check looked at, of each kind, whatever their rules
const CHECKED = { MOVIE: 1184, EPISODE: 3642 };

function compliance(vars, scenario) {
  const evaluating = scenario === 'checking' || scenario === 'first-check' || Date.now() < checkUntil;
  const rules = {
    transcoder: silent(scenario, 'transcoder') ? null : { ...TRANSCODER, reportedAt: reportedAt.transcoder },
    packager: silent(scenario, 'packager') ? null : { ...PACKAGER, reportedAt: reportedAt.packager },
  };
  const notEvaluated = [
    ...(silent(scenario, 'transcoder') ? ['The transcoder hasn’t reported its rules, so bit rates, file sizes and the video format can’t be checked.'] : []),
    ...(silent(scenario, 'packager') ? ['The packager hasn’t reported what it keeps, so surround and image subtitles can’t be checked.'] : []),
  ];
  const titles = asked(vars, scenario);
  // every rule, as katalog-manager lists them, those no title breaks with 0;
  // a rule of a worker that never reported isn't evaluated
  const off = unchecked(scenario);
  const summary = RULES.map((rule) => {
    const of = titles.filter((r) => r.findings.some((f) => f.rule === rule));
    // now and after over the same titles, those with an estimate
    const estimated = of.filter((r) => r.estimatedBytes != null);
    return {
      rule,
      titles: of.length,
      packageBytes: estimated.reduce((s, r) => s + (r.packageBytes ?? 0), 0),
      estimatedBytes: estimated.length ? estimated.reduce((s, r) => s + r.estimatedBytes, 0) : null,
      withoutEstimate: of.length - estimated.length,
      evaluated: !off.has(rule),
    };
  });
  const matching = sorted(matchingOf(titles, vars), vars.sort, vars.descending);
  const offset = vars.after ? Number(String(vars.after).replace(/^o:/, '')) || 0 : 0;
  const first = Math.min(Math.max(vars.first ?? 100, 1), 500);
  // the originals of every title; the packages now and after over the same
  // titles, those with an estimate
  const totals = (rows) => {
    const estimated = rows.filter((r) => r.estimatedBytes != null);
    return {
      titles: rows.length,
      originalBytes: rows.reduce((s, r) => s + r.originalBytes, 0),
      packageBytes: estimated.reduce((s, r) => s + (r.packageBytes ?? 0), 0),
      estimatedBytes: estimated.length ? estimated.reduce((s, r) => s + r.estimatedBytes, 0) : null,
      withoutEstimate: rows.length - estimated.length,
      fingerprint: fingerprintOf(rows),
    };
  };
  return {
    rules,
    notEvaluated,
    // of the titles of the kind and search, as katalog-manager's: none when
    // a search matches no title
    evaluatedAt: scenario === 'never' || scenario === 'first-check' || (vars.search?.trim() && !titles.length) ? null : evaluatedAt,
    evaluating,
    checkedTitles: scenario === 'never' || scenario === 'first-check' ? 0 : vars.kind ? CHECKED[vars.kind] : CHECKED.MOVIE + CHECKED.EPISODE,
    total: matching.length,
    // the totals over every title that matches, not only the page, and over
    // those of them the queue would take: not in it, and none processing
    // again can't help
    matching: totals(matching),
    queueable: totals(matching.filter(queueable)),
    queue: queueCounts(),
    // how the queue processes titles, as the settings say; the window with
    // the stand-in's zone, which the console reads in the viewer's
    processing: {
      originals: scenario === 'delete' ? 'delete-after-package' : 'keep',
      inflight: Number(settingOf('library.reencode.inflight')) || null,
      window: zoned(settingOf('library.reencode.window')),
    },
    summary,
    rows: matching.slice(offset, offset + first),
    nextCursor: offset + first < matching.length ? `o:${offset + first}` : null,
  };
}

// the re-encode queue, all of it: titles processed and within the rules have
// left the report, and are counted all the same
const PROCESSED_BEFORE = 34;
function queueCounts() {
  const count = (q) => library.filter((r) => r.queue === q).length;
  return { queued: count('queued'), processing: count('sent'), processed: PROCESSED_BEFORE + count('done'), failed: count('failed') };
}

const inQueue = (r) => r.queue === 'queued' || r.queue === 'sent';
const queueable = (r) => !inQueue(r) && !r.blocked;

// queueRework and queueReworkMatching: a title waiting or sent stays as it
// is; one the queue doesn't take, or that isn't in the library, is skipped
// with its reason. Each count is said too, null when there is nothing to
// say; nothing asked for says why nothing was queued (empty).
function enqueue(rows, unknown = [], empty = null) {
  let queued = 0;
  let already = 0;
  const skips = unknown.map((itemId) => ({ itemId, title: itemId, why: 'unknown' }));
  for (const r of rows) {
    if (inQueue(r)) already++;
    else if (r.blocked) skips.push({ itemId: r.itemId, title: nameOf(r), why: r.blocked });
    else {
      Object.assign(r, { queue: 'queued', queueReason: WAITING, queueDetail: null });
      queued++;
    }
  }
  const titles = (n) => `${fmt(n)} ${n === 1 ? 'title' : 'titles'}`;
  const queuedText = queued ? `${titles(queued)} queued to be processed again` : null;
  const alreadyText = already ? `${titles(already)} already in the queue` : null;
  let notQueuedText = null;
  if (skips.length) {
    // by reason, in the order BLOCKED says them
    const by = new Map(Object.keys(BLOCKED).map((why) => [why, skips.filter((x) => x.why === why).length]).filter(([, k]) => k));
    const n = skips.length;
    const head = `${titles(n)} ${n === 1 ? 'wasn’t' : 'weren’t'} queued`;
    notQueuedText = by.size === 1
      ? `${head}: ${n === 1 ? BLOCKED[skips[0].why].one : BLOCKED[skips[0].why].all}.`
      : `${head}: ${list([...by].map(([why, k]) => BLOCKED[why].some(k)))}.`;
  } else if (!queued && !already && empty) {
    notQueuedText = `Nothing was queued: ${empty}.`;
  }
  return {
    queued,
    alreadyQueued: already,
    skipped: skips.length,
    skippedTitles: skips.map((x) => ({ itemId: x.itemId, title: x.title, reason: BLOCKED[x.why].one })),
    message: [queuedText, alreadyText, notQueuedText].filter(Boolean).join(' · '),
    queuedText,
    alreadyText,
    notQueuedText,
  };
}

const setting = (id, key, valueText, valueType, description) => ({
  id, key, valueText, valueType, description, isSecret: valueText == null, isSet: true, updatedAt: hoursAgo(30),
});
const SETTINGS = [
  setting('1', 'library.reencode.rate', '2', 'int', 'titles of the re-encode queue sent a pass'),
  setting('2', 'library.reencode.inflight', '2', 'int', 'titles of the re-encode queue sent and not done at once'),
  setting('3', 'library.reencode.window', '23:00-07:00', 'string', 'when the re-encode queue is sent'),
  setting('4', 'tmdb.api_key', null, 'string', null),
];
const settingOf = (key) => SETTINGS.find((x) => x.key === key)?.valueText ?? null;
// the stand-in's clock is an hour east of UTC: its window, with that zone
const zoned = (w) => (w ? w.replace(/(\d{1,2}:\d{2})/g, '$1+01:00') : null);
// a set of titles, as a request for every match names it back: a hash of
// its ids (FNV-1a)
function fingerprintOf(rows) {
  let h = 0x811c9dc5;
  for (const c of rows.map((r) => r.itemId).sort().join(',')) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
const POLICY = { available: true, automatic: true, reason: null, maxAttempts: 3, backoffSeconds: 60, backoffMaxSeconds: 3600, intervalSeconds: 30 };

function reencodeQueue() {
  const count = (q) => library.filter((r) => r.queue === q).length;
  const h = new Date().getHours();
  const inside = h >= 23 || h < 7;
  return {
    queued: count('queued'),
    sent: count('sent'),
    done: count('done'),
    failed: count('failed'),
    idle: inside ? null : 'outside library.reencode.window (23:00-07:00)',
  };
}

// the processing steps that failed, by state: a few of the made-up titles,
// the latest at the top of the hour
const STEPS = ['transcode', 'package', 'analyze', 'subtitles', 'verify'];
const ERRORS = ['ffmpeg exited with status 1: invalid data found when processing input', 'the packager timed out after 3600 s', null,
  'no audio track in the original', 'checksum of the package does not match'];
function failedSteps(scenario) {
  if (scenario === 'empty' || scenario === 'never') return [];
  const hour = new Date();
  hour.setMinutes(0, 0, 0);
  const widest = {
    itemId: 'wide', itemTitle: 'An Equally Long Episode Title For The Widest Case Here', itemType: 'episode',
    seriesTitle: 'The Extraordinarily Long Name Of A Made-Up Series', seasonNumber: 12, episodeNumber: 104, step: 'chromaprint',
    failures: 3, lastError: 'a long made-up error that only the details of the row hold: the worker stopped reading the file after the first hour',
    failedAt: new Date(hour.getTime() - 60_000).toISOString(), nextRetryAt: new Date(hour.getTime() + 2 * 3600_000).toISOString(),
  };
  // two movies with one title, told apart by their year
  const namesakes = [2004, 2019].map((year) => ({
    itemId: `twin${year}`, itemTitle: 'Vellmar Station', itemType: 'movie', seriesTitle: null, seasonNumber: null, episodeNumber: null,
    year, step: 'transcode', failures: 1, lastError: ERRORS[0],
    failedAt: new Date(hour.getTime() - 120_000).toISOString(), nextRetryAt: null,
  }));
  // an episode says the first air year of its series, never its own
  const firstAired = (seriesId) => 2014 + 3 * SERIES.findIndex((s) => s.id === seriesId);
  return [{ ...widest, year: 2012 }, ...namesakes, ...library
    .filter((_, i) => i % 37 === 3)
    .slice(0, 14)
    .map((r, i) => ({
      itemId: r.itemId,
      itemTitle: r.title,
      itemType: r.kind === 'MOVIE' ? 'movie' : 'episode',
      year: r.kind === 'MOVIE' ? r.year : firstAired(r.seriesId),
      seriesTitle: r.seriesTitle ?? null,
      seasonNumber: r.season ?? null,
      episodeNumber: r.episode ?? null,
      step: STEPS[i % STEPS.length],
      failures: 1 + (i % 3),
      lastError: ERRORS[i % ERRORS.length],
      failedAt: new Date(hour.getTime() - i * 47 * 60_000).toISOString(),
      nextRetryAt: i % 3 === 2 ? null : new Date(hour.getTime() + (i + 1) * 15 * 60_000).toISOString(),
    }))];
}

// the pipeline's counts per step
const STEP_COUNTS = ['scan', 'tmdb', 'chapter', 'transcode', 'package'].map((step, i) => ({
  step, pending: 3 * i, inProgress: i % 2, done: 1200 + 40 * i, failed: i === 3 ? 2 : 0, skipped: 5, notApplicable: 0, retrying: 0, stalled: 0,
  timeoutSeconds: [900, 900, 1800, 7200, 5400][i],
}));
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
const ACTIVITY = [
  { id: 'a1', itemId: 'm001', itemTitle: 'Dunmarch', itemType: 'movie', step: 'tmdb', status: 'done', attempts: 1, error: null },
  { id: 'a2', itemId: 'm002', itemTitle: 'The Ressel Line', itemType: 'series', step: 'transcode', status: 'in_progress', attempts: 1, error: null },
  { id: 'a3', itemId: 'm003', itemTitle: 'Galdmere', itemType: 'episode', step: 'package', status: 'failed', attempts: 3, error: 'the packager timed out after 3600 s' },
  { id: 'a4', itemId: 'm004', itemTitle: 'Halvord', itemType: 'episode', step: 'subtitle', status: 'pending', attempts: 0, error: null },
  { id: 'a5', itemId: 'wide', itemTitle: 'An Equally Long Episode Title For The Widest Case Here', itemType: 'episode', step: 'blackframe', status: 'not_applicable', attempts: 0, error: null },
].map((e, i) => ({ ...e, startedAt: ago(30 * (i + 1)), finishedAt: ago(30 * (i + 1) - 5), updatedAt: ago(30 * (i + 1) - 5) }));

// The mutations the console sends, each answered as done unless the page's
// mock-fail cookie names it: "retryFailed=partly,identify=502". Modes: 502,
// 400, 403 and 404 answer that HTTP status; notdone answers what the server
// says when it did not do it; partly answers some done, some not; slow502
// waits three seconds, then answers 502 (the page can be left meanwhile).
const MUTATIONS = ['addStorage', 'updateStorage', 'removeStorage', 'moveTitle', 'endMove','removeLeftovers', 'retryStep', 'retryFailed', 'updateItem', 'updateItemFields', 'identify', 'enrichOne', 'reencodeItem', 'deleteItem', 'packageItem', 'validateItem', 'setTrackLanguage', 'queueRework', 'scanLibrary', 'scanLibraries', 'triggerScan', 'describeByHand', 'matchCandidates', 'answerMatch', 'matchChecks'];
function mutationOf(query) {
  return MUTATIONS.find((m) => new RegExp(`\\b${m}\\s*[({]`).test(query)) ?? null;
}
function failMode(req, op) {
  const raw = cookie(req, 'mock-fail');
  for (const part of raw.split(',')) {
    const [name, mode] = part.split('=');
    if (name === op && mode) return mode;
  }
  return null;
}

// The fields of the titles read so far, as updateItemFields left them: made-up
// values, one of each source.
const heldFields = new Map();
function fieldsOf(r) {
  if (!heldFields.has(r.itemId)) {
    heldFields.set(r.itemId, {
      title: r.title, sortTitle: r.title.toLowerCase(), originalTitle: 'Die Laterne am Fluss', year: r.year,
      tagline: 'Every light has a keeper.', description: 'A made-up title of the harness.',
      genres: [{ name: 'drama' }, { name: 'mystery' }], tags: ['restored', 'festival cut'],
      ageRating: { minAge: 12, minAgeOverride: null }, metadataLocked: false,
      fieldSources: { title: 'ENRICHMENT', sortTitle: 'FILE_NAME', originalTitle: 'MANUAL', year: 'FILES', tagline: 'ENRICHMENT',
        description: 'MANUAL', genres: 'ENRICHMENT', tags: 'MANUAL', minAge: 'ENRICHMENT' },
    });
  }
  return heldFields.get(r.itemId);
}

// what the next source says of a field given back, and which source that is
const NEXT = {
  TITLE: ['title', 'The Lantern at the River', 'ENRICHMENT'],
  SORT_TITLE: ['sortTitle', 'lantern at the river', 'ENRICHMENT'],
  ORIGINAL_TITLE: ['originalTitle', 'La lanterne sur le fleuve', 'ENRICHMENT'],
  YEAR: ['year', 2014, 'FILE_NAME'],
  TAGLINE: ['tagline', 'The river keeps count.', 'ENRICHMENT'],
  DESCRIPTION: ['description', 'A keeper of lights on a river that floods every spring.', 'ENRICHMENT'],
  GENRES: ['genres', ['adventure'], 'FILES'],
  TAGS: ['tags', [], null],
  MIN_AGE: ['minAge', null, 'ENRICHMENT'],
};

// updateItemFields: the set fields by hand, the given ones from the next
// source. mock-fail: enrichment, field, busy and failed are the refusals.
function writeFields(vars, mode) {
  const refuse = (message, extensions) => ({ errors: [{ message, path: ['updateItemFields'], extensions }] });
  if (mode === 'enrichment') return refuse('Enrichment gives no answer. Nothing was changed. Try again later.', { code: 'ENRICHMENT_UNAVAILABLE' });
  if (mode === 'field') return refuse('Use a year from 1888 to 2100.', { code: 'ITEM_FIELD', field: 'YEAR' });
  if (mode === 'busy') return refuse('The catalog is busy.', { code: 'CATALOG_BUSY' });
  if (mode === 'failed') return refuse('The catalog could not do this. Look at the title before you try again.', { code: 'CATALOG_FAILED' });
  const r = library.find((x) => x.itemId === vars.id);
  const held = r ? fieldsOf(r) : null;
  if (!held) return refuse(`there is no item ${vars.id}`, { code: 'NOT_FOUND' });
  const put = (key, value, source) => {
    if (key === 'minAge') held.ageRating = { ...held.ageRating, minAgeOverride: source === 'MANUAL' ? value : null };
    else if (key === 'genres') held.genres = (value ?? []).map((name) => ({ name }));
    else if (key === 'tags') held.tags = value ?? [];
    else held[key] = value;
    held.fieldSources = { ...held.fieldSources, [key]: source };
  };
  for (const [key, value] of Object.entries(vars.set ?? {})) put(key, value, 'MANUAL');
  for (const named of vars.back ?? []) put(...NEXT[named]);
  return { data: { updateItemFields: { id: vars.id, ...held } } };
}

// ---- a title that waits (?mock=waits…): the details katalog-manager and the
// transcoder put on a step; waitsodd is every text that is no wait
const WAITS = {
  waits: [['package', 'pending', 'waits_for=storage subtitle_file=The Glass Orchard (2011).de.srt']],
  waitsrecord: [['package', 'pending', 'waits_for=permission record=item.json']],
  waitstranscode: [['transcode', 'in_progress', 'waiting=storage why=source not there']],
  // a storage: no room, away (on a step that reads the original, what it said
  // before follows), and a volume the step's worker has not mounted
  waitsroom: [['transcode', 'pending', 'waits_for=no-room']],
  waitsaway: [['takein', 'pending', 'waits_for=storage-away; the source was replaced'], ['transcode', 'pending', 'waits_for=storage-away']],
  waitsmount: [['transcode', 'pending', 'waits_for=not-mounted:fast']],
  waitsodd: [
    ['package', 'pending', 'waits_for=moonlight subtitle_file=a.srt'],
    ['transcode', 'in_progress', 'waiting=gpu why=busy'],
    ['chapter', 'pending', 'no sibling episodes to fingerprint against'],
    ['takein', 'failed', 'waits_for=storage record=source.json'],
  ],
};
const waitingSteps = (scenario) => WAITS[scenario].map(([step, status, details]) => ({
  step, status, details, attempts: 1, error: null, finishedAt: null, updatedAt: ago(3), failures: 0, lastError: null,
  nextRetryAt: null, dispatchedAt: null, startedAt: null,
}));

// ---- files: a path as katalog-manager keeps it, and its storage and the path
// within it (K.C39). ?mock=noplaces is a katalog-manager without the two.
const placed = (path) => {
  const media = /^\/var\/lib\/katalog\/(.*)$/.exec(path);
  if (media) return { storage: 'media', storagePath: media[1] };
  const further = /^\/var\/lib\/katalog-volumes\/([^/]+)\/(.*)$/.exec(path);
  return further ? { storage: further[1], storagePath: further[2] } : { storage: null, storagePath: path };
};
const file = (asset) => ({ ...asset, ...placed(asset.path) });
// a title's folder as the library lays it out, with made-up ids: the same one
// for the same seed
function uuidOf(seed) {
  const h = createHash('sha256').update(seed).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const inTwo = (uuid) => `${uuid.slice(0, 2)}/${uuid}`;
const seriesFolder = (seriesId) => `/var/lib/katalog/series/${inTwo(uuidOf(seriesId))}`;
const folderOf = (r) => (r.kind === 'EPISODE' ? `${seriesFolder(r.seriesId)}/episodes/${uuidOf(r.itemId)}` : `/var/lib/katalog/movies/${inTwo(uuidOf(r.itemId))}`);
const versionOf = (r) => `${folderOf(r)}/versions/${uuidOf(`${r.itemId}/version`)}`;
// ---- what is in a title's files (K.C43). ?mock=manytracks has eleven sound
// tracks and thirty subtitles, norecord files the library has no record of
const sound = (language, codec, channels, purpose = 'main') => ({ language, variant: null, codec, channels, purpose });
const words = (language, kind = 'dialogue', from = 'file') => ({ language, variant: null, kind, from });
const picture = (bitrateKbps, [width, height, range] = [1920, 804, 'SDR']) => ({ codec: 'HEVC', bitDepth: 10, width, height, range, bitrateKbps, copied: bitrateKbps === null });
// the widest values a row has, for the state manytracks
const WIDE = [3840, 2160, 'Dolby Vision'];
// what a package holds, its original gives: a language, a track, a range and a
// picture no smaller. A subtitle the original lacks was added
const manySubtitles = () => Array.from({ length: 30 }, (_, i) => words(TRACK_LANGUAGES[i % 11], KINDS_OF[i % 3]));
const TRACK_LANGUAGES = ['eng', 'ger', 'fra', 'ita', 'spa', 'por', 'nld', 'swe', 'nor', 'dan', 'fin'];
const KINDS_OF = ['dialogue', 'sdh', 'forced'];
function contentsOf(kind, scenario) {
  if (scenario === 'norecord') return { video: null, audio: null, subtitles: null, checked: kind === 'packaged' ? 'not verified yet' : null };
  const many = scenario === 'manytracks';
  if (kind !== 'packaged') {
    return {
      video: picture(2000, many ? WIDE : undefined), checked: null,
      audio: many
        ? [...TRACK_LANGUAGES.map((l) => sound(l, 'DTS-HD MA', l === 'eng' ? 8 : 6)), sound('eng', 'AC-3', 2, 'commentary')]
        : [sound('eng', 'AAC', 6)],
      subtitles: many ? manySubtitles() : [],
    };
  }
  return {
    video: picture(null, many ? WIDE : undefined), checked: '29 Oct 2026 · every file',
    audio: many
      ? [...TRACK_LANGUAGES.map((l) => sound(l, 'AAC', 2)), sound('eng', 'E-AC-3', 6), sound('eng', 'AAC', 2, 'commentary')]
      : [sound('eng', 'AAC', 2), sound('eng', 'E-AC-3', 6)],
    subtitles: many
      ? [...manySubtitles(), words('zh-Hans', 'forced', 'added')]
      : [words('ger', 'dialogue', 'added'), words('eng', 'sdh', 'added'), words('zh-Hans', 'dialogue', 'added')],
  };
}
const diagnosticsOf = (path) => {
  const { storage, storagePath } = placed(path);
  return { sourcePath: path, sourceStorage: storage, sourceStoragePath: storagePath, sourceSize: 8_600_000_000, notes: [] };
};
// an older katalog-manager refuses a query that asks for them
const PLACES = /\b(storagePath|sourceStoragePath|unreadFolders)\b/;
const noPlaces = (query) => {
  const type = /sourceStoragePath/.test(query) ? 'PlaybackAsset' : 'Leftover';
  return { errors: [{ message: `Cannot query field "storagePath" on type "${type}".`, locations: [{ line: 2, column: 3 }] }] };
};

// ---- leftovers: folders of titles the catalog has no more. ?mock=noleftovers
// has none, unread has folders that can't be read, onlyunread nothing but
// those, manyleftovers more than a page. mock-fail removeLeftovers: stands,
// busy (refusals), partly (a folder stays, one could not be read)
const leftover = (titleId, title, days, kind, path, sizeBytes, state, detail = null) => ({
  titleId, title, removedAt: days === null ? null : ago(days * 1440), kind, path, ...placed(path), sizeBytes, state, detail,
});
const MEDIA = '/var/lib/katalog';
// a further volume, and a mount of none
const ARCHIVE = '/var/lib/katalog-volumes/archive';
const inOneText = (path) => {
  const { storage, storagePath } = placed(path);
  return storage ? `${storage}:/${storagePath}` : path;
};
const LEFTOVERS = [
  leftover('g1', 'The Glass Orchard', 3, 'HANDOFF', `${MEDIA}/packages/_inbox/g1`, 4_200_000_000, 'REMOVABLE'),
  leftover('g1', 'The Glass Orchard', 3, 'PACKAGE', `${MEDIA}/packages/movies/g1/g1`, 2_100_000_000, 'REMOVABLE'),
  leftover('g1', 'The Glass Orchard', 3, 'PACKAGE', `${MEDIA}/library/movies/g1/g1`, 12_000_000, 'KEPT', 'oldest: media:/library/movies/g1/g1/item.json, written at 2026-01-02T10:00:00Z'),
  leftover('h2', 'Harbour of Nine', 9, 'PACKAGE', `${ARCHIVE}/packages/shows/h2/h2`, 900_000_000, 'RESTORABLE', 'record: archive:/packages/shows/h2/h2/item.json'),
  leftover('i3', 'Quiet Meridian', 12, 'HANDOFF', `${MEDIA}/packages/_inbox/i3`, null, 'UNREADABLE', 'not read: media:/packages/_inbox/i3/again'),
  leftover('j4', 'The Lantern Survey', 20, 'PACKAGE', `${MEDIA}/packages/movies/j4/j4`, 0, 'WRITTEN'),
  leftover('k5', 'Salt and Signal', 31, 'PACKAGE', `${MEDIA}/packages/movies/k5/k5`, 77_000_000, 'IN_USE', 'item: m001'),
  leftover('l6', 'Vellmar Harvest', 40, 'PACKAGE', `${MEDIA}/packages/movies/l6/l6`, 5_000_000, 'ORIGINAL', 'file: media:/packages/movies/l6/l6/source.mkv'),
  leftover('m7', 'Paper Comet', 44, 'HANDOFF', `${MEDIA}/packages/_inbox/m7`, null, 'LINK', 'link: media:/packages/_inbox/m7'),
  leftover('9f1c2a7e-0000-4000-8000-000000000001', null, null, 'PACKAGE', '/mnt/old/other/9f/9f1c2a7e-0000-4000-8000-000000000001', 1_000_000, 'UNKNOWN'),
];
const MANY = Array.from({ length: 120 }, (_, i) =>
  leftover(`n${i}`, `Made-up Title ${String(i + 1).padStart(3, '0')}`, i + 1, 'PACKAGE', `${MEDIA}/packages/movies/n${i}/n${String(i).padStart(3, '0')}`, 1_000_000 * (i + 1), 'REMOVABLE'));
const UNREAD = [`${MEDIA}/packages/music`, `${ARCHIVE}/packages/movies/q9`];
const gone = new Set();
function leftoversPage(vars, scenario) {
  const all = scenario === 'noleftovers' || scenario === 'onlyunread' ? [] : scenario === 'manyleftovers' ? MANY : LEFTOVERS;
  const rows = all.filter((r) => !gone.has(r.path) && (!vars.id || r.titleId === vars.id));
  const from = vars.offset ?? 0;
  const unread = scenario === 'unread' || scenario === 'onlyunread' ? UNREAD : [];
  return { rows: rows.slice(from, from + (vars.first ?? 200)), total: rows.length, unread, unreadFolders: unread.map(inOneText) };
}
function removeLeftovers(vars, scenario, mode) {
  const refusal = (code, message) => ({ errors: [{ message, path: ['removeLeftovers'], extensions: { code } }] });
  if (mode === 'stands') return refusal('TITLE_STANDS', `nothing was removed: ${vars.id} is in the catalog`);
  if (mode === 'busy') return refusal('ITEM_BUSY', `nothing was removed: ${vars.id} is being removed already`);
  const mine = leftoversPage(vars, scenario).rows;
  const going = mine.filter((r) => r.state === 'REMOVABLE');
  const stays = mode === 'partly' ? going.slice(-1) : [];
  const went = going.filter((r) => !stays.includes(r));
  for (const r of went) gone.add(r.path);
  return {
    data: {
      removeLeftovers: {
        removed: went.length,
        bytes: went.reduce((n, r) => n + r.sizeBytes, 0),
        kept: [
          ...stays.map((r) => ({ path: r.path, ...placed(r.path), state: 'WRITTEN', detail: `made again: ${inOneText(r.path)}` })),
          ...mine.filter((r) => r.state !== 'REMOVABLE').map(({ path, state, detail }) => ({ path, ...placed(path), state, detail })),
        ],
        unread: mode === 'partly' ? [UNREAD[0]] : [],
        unreadFolders: mode === 'partly' ? [inOneText(UNREAD[0])] : [],
      },
    },
  };
}

const UNPLACED = /^(storage|storagePath|sourceStorage|sourceStoragePath|unreadFolders)$/;
function answer(query, vars, scenario, mode = null) {
  if (scenario !== 'noplaces') return answered(query, vars, scenario, mode);
  if (PLACES.test(query)) return noPlaces(query);
  if (/\bbitDepth\b/.test(query)) return { errors: [{ message: 'Cannot query field "video" on type "PlaybackAsset".', locations: [{ line: 5, column: 7 }] }] };
  return JSON.parse(JSON.stringify(answered(query, vars, scenario, mode), (key, value) => (UNPLACED.test(key) ? undefined : value)));
}

// the validation errors of a katalog-manager without the episode lists
function noLists(query) {
  const messages = [
    ...(/\$gaps: GapsFilter/.test(query) ? ['Unknown type "GapsFilter".'] : []),
    ...(/\bgaps: \$gaps/.test(query) ? ['Unknown argument "gaps" on field "Query.titles".'] : []),
    ...(/\bgapCount\b/.test(query) ? ['Cannot query field "gapCount" on type "Item".'] : []),
    ...(/\bepisodeList\b/.test(query) ? ['Cannot query field "episodeList" on type "Item".'] : []),
    ...(/\bepisodeGaps\b/.test(query) ? ['Cannot query field "episodeGaps" on type "Query".'] : []),
  ];
  return { errors: messages.map((message) => ({ message, locations: [{ line: 1, column: 1 }] })) };
}

function answered(query, vars, scenario, mode) {
  const data = {};
  const oldField = (field, type) => ({ errors: [{ message: `Cannot query field "${field}" on type "${type}".`, locations: [{ line: 2, column: 3 }] }] });
  const storages = storagesAnswer(query, vars, scenario, mode, SETTINGS);
  if (storages) return storages;
  // matching by hand: its titles, and what is said of any title's match
  const match = matchAnswer(query, vars, scenario, mode) ?? checkAnswer(query, vars, scenario, mode);
  if (match) return match;
  // ?mock=nolists: a katalog-manager that keeps no episode lists
  if (scenario === 'nolists' && /\b(gapCount|episodeList|episodeGaps)\b|\bGapsFilter\b/.test(query)) return noLists(query);
  // ?mock=gaps and gapsbig: the library of the missing episodes
  const gaps = gapsAnswer(query, vars, scenario);
  if (gaps) return gaps;
  // every other series of the harness has no list read yet
  if (scenario !== 'old' && /\bepisodeGaps\s*\(/.test(query)) {
    return { data: { episodeGaps: { total: 0, unknownSeries: scenario === 'empty' ? 0 : SERIES.length, nextCursor: null, rows: [] }, ...(vars.filtered ? { all: { total: 0 } } : {}) } };
  }
  if (/\bremoveLeftovers\s*\(/.test(query)) return scenario === 'old' ? oldField('removeLeftovers', 'Mutation') : removeLeftovers(vars, scenario, mode);
  if (/\bleftovers\s*\(/.test(query)) return scenario === 'old' ? oldField('leftovers', 'Query') : { data: { leftovers: leftoversPage(vars, scenario) } };
  if (/\bretryFailed\s*\(/.test(query)) {
    const failed = failedSteps(scenario).length;
    data.retryFailed = mode === 'partly'
      ? { retried: Math.max(failed - 2, 1), items: failed, notSent: 2, message: 'Two steps are not sent: their workers are not reachable.' }
      : mode === 'notdone'
        ? { retried: 0, items: failed, notSent: failed, message: 'No worker is reachable.' }
        : { retried: failed, items: failed, notSent: 0, message: 'The steps are tried again.' };
    return { data };
  }
  if (/\bupdateItem\s*\(/.test(query)) {
    if (vars.input?.metadataLocked === false && heldFields.has(vars.id)) heldFields.get(vars.id).metadataLocked = false;
    return { data: { updateItem: { id: vars.id } } };
  }
  if (/\bupdateItemFields\s*\(/.test(query)) {
    if (scenario === 'old') return { errors: [{ message: 'Cannot query field "updateItemFields" on type "Mutation".', locations: [{ line: 1, column: 60 }] }] };
    return writeFields(vars, mode);
  }
  if (/\benrichOne\s*\(/.test(query)) {
    return { data: { enrichOne: mode === 'notdone' ? { status: 'not_found', message: 'No title matches that search.' } : { status: 'done', message: null } } };
  }
  if (/\bidentify\s*\(/.test(query)) {
    return { data: { identify: mode === 'notdone' ? { status: 'not_found', message: 'No title matches that search.' } : { status: 'done', message: null } } };
  }
  if (/\breencodeItem\s*\(/.test(query)) {
    const r = mode === 'partly' ? { titles: 4, reencoded: 2, busy: 1, notSent: 1, message: 'One is running, one was not sent.' }
      : mode === 'notdone' ? { titles: 3, reencoded: 0, busy: 3, notSent: 0, message: 'Every title is running a transcode.' }
        : { titles: 1, reencoded: 1, busy: 0, notSent: 0, message: '' };
    return { data: { reencodeItem: { itemId: vars.id, ...r } } };
  }
  if (/\bdeleteItem\s*\(/.test(query)) return removal(query, vars, scenario, mode);
  if (/\bremovalPreview\s*\(/.test(query)) {
    if (scenario === 'old') return { errors: [{ message: 'Cannot query field "removalPreview" on type "Query".', locations: [{ line: 2, column: 3 }] }] };
    return { data: { removalPreview: removalOf(vars.id) } };
  }
  if (/\bpackageItem\s*\(/.test(query)) return { data: { packageItem: { status: 'queued', message: '', alreadyActive: false, episodesEnqueued: 0 } } };
  if (/\bvalidateItem\s*\(/.test(query)) {
    return { data: { validateItem: mode === 'notdone' ? { code: 'stale', message: 'The package is older than its source.', findings: [] } : { code: 'ok', message: '', findings: [] } } };
  }
  if (/\bsetTrackLanguage\s*\(/.test(query)) return { data: { setTrackLanguage: { id: 't1' } } };
  if (/\bretryStep\s*\(/.test(query)) {
    data.retryStep = mode === 'notdone'
      ? { retried: false, status: 'failed', message: 'The step is running.' }
      : { retried: true, status: 'pending', message: 'The step is tried again.' };
    return { data };
  }
  if (/\bqueueReworkMatching\s*\(/.test(query)) {
    // exactly the matches queueable sums up, and none when they are other
    // titles than the console named: another number (expected), or as many
    // and others (fingerprint)
    const matches = matchingOf(asked(vars, scenario), vars).filter(queueable);
    const ids = new Set(matches.map((r) => r.itemId));
    const changed =
      vars.expected != null && vars.expected !== ids.size
        ? `Nothing was queued: the matching titles changed, from ${fmt(vars.expected)} to ${fmt(ids.size)}.`
        : vars.fingerprint != null && vars.fingerprint !== fingerprintOf(matches)
          ? 'Nothing was queued: the matching titles changed.'
          : null;
    if (changed) {
      data.queueReworkMatching = { queued: 0, alreadyQueued: 0, skipped: 0, skippedTitles: [], message: changed,
        queuedText: null, alreadyText: null, notQueuedText: changed };
      return { data };
    }
    data.queueReworkMatching = enqueue(library.filter((r) => ids.has(r.itemId)), [], 'no title fits the filter anymore');
    return { data };
  }
  if (/\bqueueRework\s*\(/.test(query)) {
    const items = vars.items ?? [];
    // notdone: the queue takes none of them, whatever the titles
    if (mode === 'notdone') {
      data.queueRework = enqueue(library.filter((r) => r.blocked).slice(0, items.length || 1));
      return { data };
    }
    const rows = library.filter((r) => items.includes(r.itemId));
    data.queueRework = enqueue(rows, items.filter((id) => !rows.some((r) => r.itemId === id)), 'no title was selected');
    return { data };
  }
  if (/\brefreshCompliance\b/.test(query)) {
    checkUntil = Date.now() + 6000;
    setTimeout(() => {
      evaluatedAt = new Date().toISOString();
      for (const r of library) r.evaluatedAt = evaluatedAt;
    }, 6000);
    data.refreshCompliance = true;
    return { data };
  }
  if (/\blibraryCompliance\b/.test(query)) {
    if (scenario === 'old') {
      return {
        errors: [
          { message: 'Unknown type "ComplianceKind".', locations: [{ line: 1, column: 20 }] },
          { message: 'Unknown type "ComplianceRule".', locations: [{ line: 1, column: 45 }] },
          { message: 'Cannot query field "libraryCompliance" on type "Query".', locations: [{ line: 2, column: 3 }] },
        ],
      };
    }
    data.libraryCompliance = compliance(vars, scenario);
    // beside it, while the filter names a rule, the report of every rule's
    // titles, the summary's
    if (vars.everyRule) data.everyRule = compliance({ ...vars, rules: null, first: 0 }, scenario);
  }
  if (/\btitles\s*\(/.test(query)) {
    // old: a katalog-manager without the three views, its validation errors
    if (scenario === 'old') {
      return {
        errors: [
          { message: 'Unknown type "TitleView".', locations: [{ line: 1, column: 20 }] },
          { message: 'Unknown argument "view" on field "Query.titles".', locations: [{ line: 2, column: 10 }] },
        ],
      };
    }
    // how many the view other holds, asked by itself
    if (/titles\(view: OTHER, first: 1\)/.test(query)) {
      data.titles = { total: scenario === 'empty' ? 0 : picked({ view: 'OTHER', scenario }).length };
      return { data };
    }
    const { refused, ...page } = titlesPage(vars, scenario);
    if (refused) return { errors: [{ path: ['titles'], ...refused }] };
    data.titles = page;
    // while anything is filtered, how many the view holds in all
    if (vars.filtered) data.all = { total: scenario === 'empty' ? 0 : picked({ view: vars.view, scenario }).length };
  }
  if (/\blibraries\s*\{/.test(query)) {
    // old: it has no libraries either
    if (scenario === 'old') return { errors: [{ message: 'Cannot query field "libraries" on type "Query".', locations: [{ line: 1, column: 3 }] }] };
    data.libraries = librariesOf(scenario);
  }
  // old: a katalog-manager without the fields' sources, nor the counts below:
  // every unknown field is refused at once, as a query is checked whole
  const noViews = /\bitem\s*\(id:/.test(query) && /\bcatalogStatus\b/.test(query)
    ? ['catalogStatus', 'seasonCount', 'series', 'previousEpisode', 'nextEpisode'].map((field) => ({
      message: `Cannot query field "${field}" on type "Item".`, locations: [{ line: 9, column: 5 }],
    }))
    : [];
  if (scenario === 'old' && /\bitem\s*\(id:/.test(query) && /\b(originalTitle|fieldSources)\b/.test(query)) {
    return {
      errors: [
        { message: 'Cannot query field "originalTitle" on type "Item".', locations: [{ line: 3, column: 40 }] },
        { message: 'Cannot query field "fieldSources" on type "Item".', locations: [{ line: 3, column: 120 }] },
        ...(/\b(episodeCount trackCount)\b/.test(query)
          ? [
              { message: 'Cannot query field "episodeCount" on type "Item".', locations: [{ line: 9, column: 5 }] },
              { message: 'Cannot query field "trackCount" on type "Item".', locations: [{ line: 9, column: 18 }] },
            ]
          : []),
        ...noViews,
      ],
    };
  }
  // old: a katalog-manager without the counts of a title's tabs
  if (scenario === 'old' && /\bitem\s*\(id:/.test(query) && /\b(episodeCount trackCount)\b/.test(query)) {
    return {
      errors: [
        { message: 'Cannot query field "episodeCount" on type "Item".', locations: [{ line: 3, column: 5 }] },
        { message: 'Cannot query field "trackCount" on type "Item".', locations: [{ line: 3, column: 18 }] },
        ...noViews,
      ],
    };
  }
  if ((scenario === 'old' || scenario === 'noviews') && noViews.length) return { errors: noViews };
  if (/\bitem\s*\(id:/.test(query)) {
    // a title's page: one of the made-up titles, with a little of each tab
    const r = library.find((x) => x.itemId === vars.id);
    data.item = r && {
      id: r.itemId, type: r.kind === 'MOVIE' ? 'movie' : 'episode', title: r.title, year: r.year, tagline: null, rating: null,
      description: 'A made-up title of the harness.', posterUrl: null, runtimeMin: 96, isPackaged: true, metadataLocked: false,
      overallStatus: { overallStatus: 'complete', doneCount: 5, totalSteps: 5 },
      processingSteps: [
        { step: 'transcode', status: 'failed', attempts: 3, error: null, finishedAt: ago(40), updatedAt: ago(40), failures: 2, lastError: 'ffmpeg exited with status 1: invalid data found when processing input', nextRetryAt: new Date(Date.now() + 25 * 60_000).toISOString(), dispatchedAt: null, startedAt: ago(50) },
        { step: 'package', status: 'in_progress', attempts: 1, error: null, finishedAt: null, updatedAt: ago(5), failures: 0, lastError: null, nextRetryAt: null, dispatchedAt: ago(9), startedAt: ago(8) },
        { step: 'analyze', status: 'pending', attempts: 0, error: null, finishedAt: null, updatedAt: ago(3), failures: 0, lastError: null, nextRetryAt: null, dispatchedAt: ago(2), startedAt: null },
        { step: 'subtitles', status: 'done', attempts: 2, error: null, finishedAt: ago(90), updatedAt: ago(90), failures: 1, lastError: 'the first try timed out', nextRetryAt: null, dispatchedAt: null, startedAt: ago(100) },
        { step: 'verify', status: 'done', attempts: 1, error: null, finishedAt: evaluatedAt, updatedAt: evaluatedAt, failures: 0, lastError: null, nextRetryAt: null, dispatchedAt: null, startedAt: null },
      ],
      tracks: [
        { kind: 'audio', ordinal: 0, sourceLanguage: 'eng', languageOverride: null, effectiveLanguage: 'eng', title: null, format: 'ac3', forced: false, reported: true },
        { kind: 'audio', ordinal: 1, sourceLanguage: 'ger', languageOverride: 'fra', effectiveLanguage: 'fra', title: 'commentary', format: 'aac', forced: false, reported: true },
        { kind: 'subtitle', ordinal: 0, sourceLanguage: null, languageOverride: null, effectiveLanguage: 'und', title: null, format: 'srt', forced: false, reported: true },
        { kind: 'subtitle', ordinal: 1, sourceLanguage: null, languageOverride: 'ger', effectiveLanguage: 'ger', title: 'Director’s notes', format: 'ass', forced: true, reported: false },
      ],
      assets: [
        // m002's original was retired: it has its package alone
        ...(r.itemId === 'm002' ? [] : [{ id: 'a-original', ...file({ path: `${versionOf(r)}/original.mkv`, kind: 'primary', codec: 'hevc', resolution: '1920x804', sizeBytes: 2_600_000_000, sizeMB: 2480, audioCodec: 'aac', audioChannels: 6 }), ...contentsOf('primary', scenario) }]),
        // the catalog's record of the package, which is a folder without a file
        // name: its place is the folder; its codecs as the players name them
        { id: 'a-package', ...file({ path: `${versionOf(r)}/package.json`, kind: 'packaged', codec: 'hvc1.2.4.L120.90', resolution: '1920x804', sizeBytes: 3_100_000_000, sizeMB: 2956, audioCodec: 'mp4a.40.2', audioChannels: 2 }), storagePath: placed(versionOf(r)).storagePath, ...contentsOf('packaged', scenario) },
        // what is left of m001's first original, which is deleted: its record
        ...(r.itemId === 'm001' ? [{ id: 'a-deleted', ...file({ path: `${folderOf(r)}/sources/${uuidOf(`${r.itemId}/source`)}`, kind: 'original', codec: 'mpeg2video', resolution: '720x576', sizeBytes: 4_300_000_000, sizeMB: 4100, audioCodec: 'mp2', audioChannels: 2 }),
          video: { codec: 'MPEG-2', bitDepth: 8, width: 720, height: 576, range: null, bitrateKbps: null, copied: false },
          audio: [sound('ger', 'MP2', 2)], subtitles: [words('ger', 'forced')], checked: null }] : []),
      ],
      segments: [], chapters: [{ ordinal: 1, title: 'Opening', startMs: 0, endMs: 300000 }], trailerLinks: [],
      genres: [{ name: 'drama' }],
      people: [{ id: 'pc1', role: 'cast', job: null, character: 'Dr. Vane', order: 1, episodeCount: null, person: { id: 'p1', name: 'Ilse Marwick' } }],
      tags: [], externalIds: [], diagnostics: diagnosticsOf(`${versionOf(r)}/original.mkv`),
      // a title with files of its own counts its tracks, and no episodes
      episodeCount: null, trackCount: 4,
    };
    // a title that waits
    if (data.item && WAITS[scenario]) Object.assign(data.item, { processingSteps: waitingSteps(scenario), isPackaged: false, overallStatus: { overallStatus: 'pending', doneCount: 4, totalSteps: 5 } });
    // the fields and their sources, where the catalog has them
    if (data.item && scenario !== 'old') Object.assign(data.item, fieldsOf(r));
    // its status, and for an episode its series
    if (data.item && scenario !== 'old') {
      const listedItem = catalog.find((c) => c.id === r.itemId);
      Object.assign(data.item, {
        catalogStatus: listedItem ? catalogStatusOf(listedItem) : 'DONE',
        backdropUrl: null, seasonNumber: r.season, episodeNumber: r.episode,
        series: r.seriesId ? { id: r.seriesId, title: r.seriesTitle } : null, previousEpisode: null, nextEpisode: null,
        seasonCount: null, readyEpisodeCount: null, goneEpisodeCount: null, episodeBytes: null,
      });
    }
  }
  // an episode of a series' page, with its neighbours
  if (/\bitem\s*\(id:/.test(query) && !data.item) {
    for (const x of SERIES) {
      const all = listed(episodesOf(x, scenario));
      const i = all.findIndex((e) => e.id === vars.id);
      if (i < 0) continue;
      const e = all[i];
      const beside = (n) => (n ? { id: n.id, seasonNumber: n.seasonNumber, episodeNumber: n.episodeNumber } : null);
      data.item = {
        id: e.id, type: 'episode', title: e.title, year: 2017, tagline: null, rating: 7.9, description: 'A made-up episode of the harness.',
        posterUrl: e.backdropUrl, backdropUrl: e.backdropUrl, runtimeMin: e.runtimeMin, isPackaged: e.ready, metadataLocked: false,
        overallStatus: { overallStatus: 'complete', doneCount: 5, totalSteps: 5 }, processingSteps: [], tracks: [], assets: [], segments: [],
        chapters: [], trailerLinks: [], genres: [{ name: 'Drama' }], people: [], tags: [], externalIds: [], diagnostics: null,
        episodeCount: null, trackCount: 0, seasonNumber: e.seasonNumber, episodeNumber: e.episodeNumber,
        ...(scenario === 'old' ? {} : { catalogStatus: e.catalogStatus, series: { id: x.id, title: x.title },
          previousEpisode: beside(all[i - 1]), nextEpisode: beside(all[i + 1]) }),
      };
    }
    const other = OTHERS.find((o) => o.id === vars.id);
    if (other) {
      data.item = { ...other, tagline: null, rating: null, description: 'A made-up title of the harness.', posterUrl: null, backdropUrl: null,
        runtimeMin: null, isPackaged: false, metadataLocked: false, overallStatus: null, processingSteps: [], tracks: [], assets: [],
        segments: [], chapters: [], trailerLinks: [], genres: [], people: [], tags: [], externalIds: [], diagnostics: null,
        episodeCount: null, trackCount: null, catalogStatus: 'DONE', series: null, previousEpisode: null, nextEpisode: null };
    }
  }
  if (/\bitem\s*\(id:/.test(query) && !data.item && SERIES.some((x) => x.id === vars.id)) {
    const x = SERIES.find((y) => y.id === vars.id);
    data.item = { id: x.id, type: 'series', title: x.title, year: 2017, tagline: null, rating: null, description: 'A made-up series of the harness.',
      posterUrl: null, runtimeMin: null, isPackaged: false, metadataLocked: false, overallStatus: { overallStatus: 'processing', doneCount: 3, totalSteps: 5 },
      processingSteps: [], tracks: [], assets: [], segments: [], chapters: [], trailerLinks: [], genres: [],
      // a series' cast says how many episodes each covers: a count, a zero and no count
      people: [
        { id: 'pc1', role: 'cast', job: null, character: 'Dr. Vane', order: 1, episodeCount: 12, person: { id: 'p1', name: 'Ilse Marwick' } },
        { id: 'pc2', role: 'cast', job: null, character: 'The Ferryman', order: 2, episodeCount: 0, person: { id: 'p2', name: 'Tobias Renn' } },
        { id: 'pc3', role: 'cast', job: null, character: 'Mrs. Holt', order: 3, episodeCount: null, person: { id: 'p3', name: 'Edda Falk' } },
        { id: 'pc4', role: 'cast', job: null, character: 'The Clerk', order: 4, episodeCount: 1234, person: { id: 'p4', name: 'Orm Kessel' } },
      ],
      tags: [], externalIds: [],
      diagnostics: { ...diagnosticsOf(seriesFolder(x.id)), sourceSize: 0 },
      // s4 has no episodes yet: a zero
      episodeCount: null, trackCount: null };
    Object.assign(data.item, numbersOf(x, scenario), { genres: [{ name: 'Drama' }, { name: 'Mystery' }], seasonNumber: null, episodeNumber: null,
      backdropUrl: null, ageRating: { minAge: 12, minAgeOverride: null, effectiveMinAge: 12 }, series: null, previousEpisode: null, nextEpisode: null });
    if (scenario === 'old') for (const f of ['catalogStatus', 'seasonCount', 'readyEpisodeCount', 'goneEpisodeCount', 'episodeBytes']) delete data.item[f];
  }
  // a season of a series: no files of its own
  const season = /\bitem\s*\(id:/.test(query) ? SEASONS.find((x) => x.id === vars.id) : null;
  if (season) {
    data.item = { id: season.id, type: 'season', title: season.title, year: null, tagline: null, rating: null, description: 'A made-up season of the harness.',
      posterUrl: null, runtimeMin: null, isPackaged: false, metadataLocked: false, overallStatus: null, processingSteps: [], tracks: [], assets: [],
      segments: [], chapters: [], trailerLinks: [], genres: [], people: [], tags: [], externalIds: [], diagnostics: null, episodeCount: null, trackCount: null };
  }
  // old: it has no counts to answer
  if (scenario === 'old' && data.item) {
    delete data.item.episodeCount;
    delete data.item.trackCount;
  }
  if (/\bepisodes\s*\(seriesId:/.test(query)) {
    if (scenario === 'old') return { errors: [{ message: 'Cannot query field "catalogStatus" on type "Item".' }] };
    const x = SERIES.find((y) => y.id === vars.id) ?? SERIES[0];
    const from = vars.offset ?? 0;
    data.episodes = listed(episodesOf(x, scenario)).slice(from, from + 200);
  }
  // a person and their credits, made up: an episode of a series, and a movie
  // whose title is one word with no space
  if (/\bperson\s*\(id:/.test(query)) {
    const longWord = 'Unbroken'.padEnd(52, 'x');
    data.person = vars.id === 'none' ? null : {
      id: vars.id, name: 'Ilse Marwick', sortName: 'Marwick, Ilse', alsoKnownAs: [], birthDate: '1970-04-02', deathDate: null,
      birthPlace: null, biography: [], tmdbPersonId: '4412', imdbId: null, knownForDepartment: 'acting', metadataLocked: false,
      lockedFields: [], tmdbFetchedAt: ago(500), modifiedAt: ago(100),
      credits: [
        { id: 'cr1', role: 'cast', job: null, character: 'Dr. Vane', episodeCount: 12, item: { id: 's1e1', title: 'Chapter 2', year: 2019, seasonNumber: 1, episodeNumber: 2, parent: { id: 's1', title: 'Pellam Bay' } } },
        { id: 'cr2', role: 'cast', job: null, character: 'The Ferryman', episodeCount: null, item: { id: 'm001', title: longWord, year: 2011, seasonNumber: null, episodeNumber: null, parent: null } },
        { id: 'cr3', role: 'crew', job: 'director', character: null, episodeCount: 0, item: { id: 'm002', title: 'Vellmar Station', year: 2019, seasonNumber: null, episodeNumber: null, parent: null } },
      ],
    };
  }
  if (/\bgenres\s*\{\s*name\s*\}\s*\}$/.test(query)) data.genres = scenario === 'empty' ? [] : GENRES.map((name) => ({ name }));
  if (/\bsettings\b/.test(query)) data.settings = SETTINGS;
  if (/\bretryPolicy\b/.test(query)) data.retryPolicy = POLICY;
  // old: a katalog-manager whose failed steps have no year
  if (scenario === 'old' && /\bprocessingOverview\b/.test(query) && /\bepisodeNumber year\b/.test(query)) {
    return { errors: [{ message: 'Cannot query field "year" on type "FailedStep".', locations: [{ line: 3, column: 87 }] }] };
  }
  if (/\bprocessingOverview\b/.test(query)) {
    const failed = failedSteps(scenario);
    data.processingOverview = { steps: scenario === 'empty' ? [] : STEP_COUNTS, failed: failed.slice(0, vars.limit ?? 100), failedTotal: failed.length, retry: POLICY, reencodeQueue: reencodeQueue() };
    // old: it has no year to answer, whatever is asked
    if (scenario === 'old') data.processingOverview.failed.forEach((f) => delete f.year);
  }
  // the other tabs read, empty: enough for each to render beside this one
  // the scans, as the scan sends them (running, done, failed): the last has the widest counts
  if (/\bscanJobs\b/.test(query)) {
    data.scanJobs = scenario === 'empty' ? [] : [
      { id: 'sj1', source: 'source-a', status: 'done', startedAt: ago(90), finishedAt: ago(80), errorMessage: null, filesSeen: 12345, itemsInserted: 1234, itemsUpdated: 567 },
      { id: 'sj2', source: '/folder-one/batch-two/a-long-folder-name-for-the-width', status: 'failed', startedAt: ago(300), finishedAt: ago(290), errorMessage: 'reading /library/shows: permission denied', filesSeen: 98765, itemsInserted: 0, itemsUpdated: 0 },
      { id: 'sj3', source: 'source-a', status: 'running', startedAt: ago(5), finishedAt: null, errorMessage: null, filesSeen: 3, itemsInserted: 1, itemsUpdated: 0 },
      { id: 'sj4', source: 'source-a', status: 'failed', startedAt: ago(700), finishedAt: ago(690), errorMessage: null, filesSeen: 0, itemsInserted: 0, itemsUpdated: 0 },
      { id: 'sj5', source: 'source-a', status: 'done', startedAt: ago(1500), finishedAt: ago(1400), errorMessage: null, filesSeen: 1234567, itemsInserted: 123456, itemsUpdated: 654321 },
    ];
  }
  if (/\bscans\s*\(/.test(query)) {
    if (scenario === 'old') {
      return {
        errors: [
          { message: 'Unknown type "ScanStarter".', locations: [{ line: 1, column: 27 }] },
          { message: 'Unknown type "ScanState".', locations: [{ line: 1, column: 46 }] },
          { message: 'Cannot query field "scans" on type "Query".', locations: [{ line: 2, column: 3 }] },
        ],
      };
    }
    const { refused, ...page } = scansPage(vars, scenario);
    if (refused) return { errors: [{ path: ['scans'], ...refused }] };
    data.scans = page;
    if (vars.filtered) data.all = { total: scansPage({}, scenario).total };
  }
  // what starts a scan; old has neither of the libraries' two
  if (/\bscanLibrar(y|ies)\s*[({]/.test(query)) {
    if (scenario === 'old') return { errors: [{ message: 'Cannot query field "scanLibraries" on type "Mutation".', locations: [{ line: 1, column: 24 }] }] };
    if (mode === 'notdone') return { errors: [{ message: 'the library has no folder to scan' }] };
    if (/\bscanLibraries\b/.test(query) && !/\$id/.test(query)) data.scanLibraries = librariesOf(scenario).map((l) => scanOf(l.id));
    else data.scanLibrary = scanOf(vars.id);
  }
  if (/\btriggerScan\s*\(/.test(query)) {
    for (const l of librariesOf(scenario)) scanOf(l.id);
    data.triggerScan = { id: 'sj6', status: 'running' };
  }
  if (/\bactivity\b/.test(query)) data.activity = scenario === 'empty' ? [] : ACTIVITY;
  return { data };
}

// the report as katalog-manager's CSV serves it: every title the filter
// matches, in its order, a line each, named by the kind and when the check
// ran, in UTC
const CSV_COLUMNS = ['item_id', 'kind', 'title', 'year', 'series', 'season', 'episode', 'width', 'height', 'video_codec',
  'video_bitrate_bps', 'bitrate_estimated', 'bitrate_cap_bps', 'size_cap_bytes', 'duration_s', 'original_bytes',
  'package_bytes', 'estimated_bytes', 'package_audio', 'original_audio', 'rules', 'outcome', 'blocked_reason', 'queue',
  'checked_at'];
const QUEUE_ENUM = { queued: 'QUEUED', sent: 'PROCESSING', failed: 'NEEDS_ATTENTION' };
// a text a spreadsheet would take for a formula starts with a quote
const text = (v) => (v != null && /^[=+\-@\t\r]/.test(String(v)) ? `'${v}` : v);
const csvName = (kind) => {
  const what = kind === 'MOVIE' ? 'movies' : kind === 'EPISODE' ? 'episodes' : 'all';
  const at = new Date(evaluatedAt).toISOString();
  return `rules-${what}-${at.slice(0, 10)}T${at.slice(11, 13)}${at.slice(14, 16)}Z.csv`;
};
const cell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const whole = (n) => (n == null ? null : Math.round(n));
function csvOf(rows) {
  const lines = rows.map((r) =>
    [r.itemId, r.kind, text(r.title), r.year, text(r.seriesTitle), r.season, r.episode, ...(r.resolution ?? '×').split('×').map((n) => n || null),
      r.videoCodec, whole(r.videoBitrate), r.videoBitrateEstimated, whole(r.bitrateCap), whole(r.sizeCap), r.durationSeconds,
      whole(r.originalBytes), whole(r.packageBytes), whole(r.estimatedBytes), text(r.packageAudio), text(r.originalAudio),
      [...new Set(r.findings.map((f) => f.rule))].join(';'), r.outcome, text(r.blocked ? BLOCKED[r.blocked].one : null),
      QUEUE_ENUM[r.queue] ?? null, new Date(r.evaluatedAt).toISOString().replace(/\.\d+Z$/, 'Z')].map(cell).join(','),
  );
  return [CSV_COLUMNS.join(','), ...lines].join('\r\n') + '\r\n';
}

// the launchpad's answer: made-up spaces and their tiles
const LAUNCHPAD = {
  spaces: [
    { key: 'watch', title: 'watch', tiles: [
      { key: 'player', title: 'player', description: 'Watch what the library holds', icon: 'play', href: '/player/', open: 'newtab' },
    ] },
    { key: 'library', title: 'library', tiles: [
      { key: 'catalog', title: 'catalog', description: 'Every title and its files', icon: 'film', href: '/katalog/', open: 'navigate' },
      { key: 'catalog-admin', title: 'catalog admin', description: 'Scans, processing and rules', icon: 'folder-search', href: '/katalog-manage/', open: 'navigate' },
      { key: 'acquire', title: 'acquire', description: 'Find and request titles', icon: 'download', href: '/acquire/', open: 'navigate', disabled: true },
    ] },
    { key: 'settings', title: 'settings', tiles: [
      { key: 'people', title: 'people', description: 'Who may sign in, and their roles', icon: 'users', href: '/portal/people', open: 'navigate' },
    ] },
  ],
};

function cookie(req, name) {
  const m = (req.headers.cookie ?? '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : '';
}

createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  const scenario = cookie(req, 'mock-rules');
  if (path === '/api/manage/stream') {
    // the catalog stream: open, and quiet
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    res.write(': mock\n\n');
    const t = setInterval(() => res.write(': ping\n\n'), 15_000);
    req.on('close', () => clearInterval(t));
    return;
  }
  if (path === '/api/manage/compliance.csv' && req.method === 'GET') {
    if (scenario === 'down') {
      res.writeHead(502).end('bad gateway');
      return;
    }
    const q = new URL(req.url ?? '/', 'http://localhost').searchParams;
    const vars = { kind: q.get('kind') || null, rules: q.get('rules') ? q.get('rules').split(',') : null, search: q.get('search') || null };
    const rows = sorted(matchingOf(asked(vars, scenario), vars), q.get('sort') || 'PACKAGE_SIZE', q.get('descending') !== 'false');
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8; header=present',
      'Content-Disposition': `attachment; filename=${csvName(vars.kind)}`,
      'Cache-Control': 'no-store',
    });
    res.end(csvOf(rows));
    return;
  }
  if (path === '/api/manage/titles.csv' && req.method === 'GET') {
    const q = new URL(req.url ?? '/', 'http://localhost').searchParams;
    const unknown = [...q.keys()].find((name) => !TITLE_PARAMETERS.includes(name));
    if (scenario === 'down' || scenario === 'old' || unknown) {
      res.writeHead(unknown ? 400 : scenario === 'old' ? 404 : 502).end(unknown ? `${unknown} is no parameter of titles.csv` : 'no');
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8; header=present',
      'Content-Disposition': `attachment; filename=titles-${new Date().toISOString().slice(0, 16).replace(':', '')}Z.csv`,
      'Cache-Control': 'no-store',
    });
    res.end(titlesCsv(q));
    return;
  }
  if (path === '/api/manage/gaps.csv' && req.method === 'GET') {
    const q = new URL(req.url ?? '/', 'http://localhost').searchParams;
    const unknown = [...q.keys()].find((name) => !GAPS_CSV_PARAMETERS.includes(name));
    if (scenario === 'down' || scenario === 'old' || scenario === 'nolists' || unknown) {
      res.writeHead(unknown ? 400 : scenario === 'down' ? 502 : 404).end(unknown ? `${unknown} is no parameter of gaps.csv` : 'no');
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8; header=present',
      'Content-Disposition': `attachment; filename=missing-episodes-${new Date().toISOString().slice(0, 16).replace(':', '')}Z.csv`,
      'Cache-Control': 'no-store',
    });
    res.end(gapsCsv(q, scenario));
    return;
  }
  const picture = req.method === 'GET' ? matchArtwork(path) : null;
  if (picture) {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
    res.end(picture);
    return;
  }
  if (path === '/api/portal/launchpad' && req.method === 'GET') {
    if (scenario === 'down') {
      res.writeHead(502).end('bad gateway');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(LAUNCHPAD));
    return;
  }
  if (path === '/api/manage/query' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let q;
      try {
        q = JSON.parse(body);
      } catch {
        res.writeHead(400).end('bad json');
        return;
      }
      if ((scenario === 'previewdown' && /\bremovalPreview\b/.test(q.query ?? '')) || (scenario === 'down' && /\blibraryCompliance\b/.test(q.query ?? '')) || (scenario === 'stepsdown' && /\bprocessingOverview\b/.test(q.query ?? '')) || (scenario === 'episodesdown' && /\bepisodes\s*\(seriesId:/.test(q.query ?? '')) || (scenario === 'listsdown' && /\b(scanJobs|scans|settings|titles|episodeGaps)\b/.test(q.query ?? ''))) {
        res.writeHead(502).end('bad gateway');
        return;
      }
      const op = mutationOf(q.query ?? '');
      const mode = op ? failMode(req, op) : null;
      const status = { 502: 502, 400: 400, 403: 403, 404: 404, slow502: 502 }[mode ?? ''];
      // a little latency, as over a network
      setTimeout(() => {
        if (status) {
          res.writeHead(status).end('refused');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(answer(q.query ?? '', q.variables ?? {}, scenario, mode)));
      }, mode === 'slow502' ? 3000 : 120);
    });
    return;
  }
  res.writeHead(404).end();
}).listen(PORT, function () {
  console.log(`mock katalog-manager on http://localhost:${this.address().port}`);
});
