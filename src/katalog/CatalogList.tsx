import { useCallback, useEffect, useRef, useState } from 'react';
import { DataTable, Badge, Banner, Button, DateCell, EmptyState, FilterBar, Heading, KeepCase, Spinner, Status, TextLink, Toolbar } from '@nalet/design-system';
import type { DataTableColumn, DataTableSort, FilterDef } from '@nalet/design-system';
import { Download, LayoutGrid, Rows3 } from 'lucide-react';
import { SERIES_GAPS_POPIN, TITLES_NARROW_REM, TITLES_POPIN, TITLES_POSTER_REM } from './tables';
import { useNarrow } from '../lib/useNarrow';
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import {
  DEFAULT_SORT,
  NO_TITLES_FILTER,
  TITLE_TYPES,
  VIEW_FILTERS,
  VIEW_SORTS,
  filtered,
  firstDir,
  titlesFilterOf,
  titlesParamsOf,
  titlesSortOf,
  type ListHandOver,
  type ListView,
  type TitleSortKey,
  type TitlesFilter,
  type TitlesSort,
} from '../lib/apps';
import { useArtwork, useSeen } from '../lib/artwork';
import { useQuery } from '../lib/useQuery';
import { KATALOG_BASE, useGql } from '../lib/gql';
import { codeOf } from '../lib/errors';
import { useDownload } from '../lib/download';
import { HAS_ORIGINAL_OPTIONS, yearOptions } from './catalog';
import {
  LIBRARIES_Q,
  SERIES_TITLES_Q,
  TITLES_Q,
  effectiveFilter,
  matchText,
  noGaps,
  noLibraries,
  titlesCsvUrl,
  titlesVariables,
  withoutGaps,
  wordsClass,
  type TitleRow,
} from './titles';
import type { ReadPage } from './paged';
import { listNumbers } from './lists';
import { usePagedList } from './usePagedList';
import { ListFooter, SortSelect } from './ListParts';
import { sizeText } from './compliance';
import { fmtCount } from './numbers';
import { noticeFrom, type DeletionNotice } from './deletion';
import { titleDeleted } from './outcome';
import { statusShown } from './catalogStatus';
import { adminViewHref } from './processing';
import { BASE_NOSLASH } from '../lib/basepath';
import { CouldNot, Stale, useAfter } from './ViewStates';
import { useOutcome } from './useOutcome';
import { Posters } from './Posters';
import { comesBack, keepLayout, layoutOf, placeOf, type Layout } from './listPlace';
import { useListPlace } from './useListPlace';
import { MISSING_WORDS as M, TITLES_WORDS as W, VIEW_WORDS, couldnt } from './words';

const GENRES_Q = `{ genres { name } }`;

const all = { label: W.all, value: '' };
const TYPE_OPTIONS = [all, ...TITLE_TYPES.map((t) => ({ label: t as string, value: t as string }))];
const MATCH_OPTIONS = [all, { label: W.matched, value: 'matched' }, { label: W.notMatched, value: 'not-matched' }, { label: W.byHand, value: 'by-hand' }];
const FILE_OPTIONS = [all, { label: W.gone, value: 'gone' }];
const GAPS_OPTIONS = [all, { label: M.yes, value: 'some' }, { label: M.no, value: 'none' }, { label: M.unknown, value: 'unknown' }];

// the columns that sort on the server, by the name each has in the address,
// and the word the select of a narrow box and of the posters has for it
const SORT_COLUMNS: Record<TitleSortKey, string> = {
  added: 'added',
  title: 'title',
  year: 'year',
  original: 'originalBytes',
  package: 'packageBytes',
  seasons: 'seasons',
  episodes: 'episodes',
  ready: 'ready',
  gone: 'gone',
  size: 'size',
  gaps: 'gaps',
};
const SORT_WORDS: Record<TitleSortKey, string> = {
  added: W.added,
  title: W.title,
  year: W.year,
  original: W.original,
  package: W.package,
  seasons: W.seasons,
  episodes: W.episodes,
  ready: W.ready,
  gone: W.filesGone,
  size: W.size,
  gaps: M.missing,
};

// a number of a series, and '—' where katalog-manager says none
const numberColumn = (id: string, header: string, of: (r: TitleRow) => number | null): DataTableColumn<TitleRow> => ({
  id,
  header,
  align: 'right',
  importance: 'low',
  firstSortDirection: 'descending',
  cell: (r) => {
    const n = of(r);
    return <span className="kat__num">{n == null ? '—' : fmtCount(n)}</span>;
  },
});

const sizeColumn = (id: string, header: string, of: (r: TitleRow) => number | null): DataTableColumn<TitleRow> => ({
  id,
  header,
  align: 'right',
  importance: 'low',
  firstSortDirection: 'descending',
  cell: (r) => <span className="kat__num">{sizeText(of(r))}</span>,
});

// What a series has: its numbers, how many of its episodes are missing where
// katalog-manager keeps the lists (gaps), and what its episodes take on disk.
const seriesColumns = (gaps: boolean): DataTableColumn<TitleRow>[] => [
  numberColumn('seasons', W.seasons, (r) => r.seasonCount),
  numberColumn('episodes', W.episodes, (r) => r.episodeCount),
  ...(gaps ? [numberColumn('gaps', M.missing, (r) => r.gapCount ?? null)] : []),
  numberColumn('ready', W.ready, (r) => r.readyEpisodeCount),
  { ...numberColumn('gone', W.filesGone, (r) => r.goneEpisodeCount), wrapHeader: gaps },
  sizeColumn('size', W.size, (r) => r.episodeBytes),
];

// What a movie and anything else has on disk: whether it has an original, a
// word either way, '—' only where katalog-manager says nothing (a season, an
// album), the sizes of its originals and of its package, and whether it is
// packaged.
const diskColumns: DataTableColumn<TitleRow>[] = [
  {
    id: 'hasOriginal',
    header: W.hasOriginal,
    wrapHeader: true,
    importance: 'low',
    sortable: false,
    cell: (r) =>
      r.hasOriginal == null ? (
        '—'
      ) : r.hasOriginal ? (
        <Badge tone="green" dot>
          yes
        </Badge>
      ) : (
        <Badge tone="neutral">no</Badge>
      ),
  },
  sizeColumn('originalBytes', W.original, (r) => r.originalBytes),
  sizeColumn('packageBytes', W.package, (r) => r.packageBytes),
  {
    id: 'isPackaged',
    header: W.packaged,
    importance: 'low',
    sortable: false,
    cell: (r) =>
      r.isPackaged ? (
        <Badge tone="green" dot>
          {W.ready}
        </Badge>
      ) : (
        <Badge tone="neutral">—</Badge>
      ),
  },
];

// the genres and libraries as last read, so that a list come back to asks its
// question at once
const known: { genres: string[] | null; libraries: { id: string; name: string }[] | null } = { genres: null, libraries: null };

/** The view movies, series or other: the search, the filters and the sort in
 *  the address, the list 50 at a time as a table or, for movies and series, as
 *  posters. */
export function CatalogList({ view }: { view: ListView }) {
  const words = VIEW_WORDS[view];
  const nav = useNavigate();
  const navigation = useNavigationType();
  // What a title's page just deleted, if it did (see ItemDetail's delete).
  const loc = useLocation();
  const deleted = noticeFrom(loc.state);
  const gql = useGql();
  // the latest fetcher: a silent renew of the token does not read the list again
  const gqlRef = useRef(gql);
  gqlRef.current = gql;
  // where the admin was, where this is a list come back to
  const [back] = useState(() => (comesBack(navigation, loc.state) ? placeOf<TitleRow>(view) : null));

  // the search, the filters and the sort are in the address, so a list can be
  // linked to and comes back with a reload and the back button; a change
  // replaces the address, it adds no step to the history
  const [params, setParams] = useSearchParams();
  const asked = titlesFilterOf(params, view);
  const named = titlesSortOf(params, view);
  // A katalog-manager that keeps no episode lists refuses a series' missing
  // episodes: the view is then as it was, without the column, the filter and
  // the mark. Its first answer says so.
  const [gapless, setGapless] = useState(false);
  const gaplessRef = useRef(false);
  const gaps = view === 'series' && !gapless;
  const sort = gapless && named.sort === 'gaps' ? DEFAULT_SORT : named;

  const [layout, setLayout] = useState<Layout>(() => (view === 'other' ? 'table' : layoutOf(view)));
  const posters = layout === 'posters';
  const show = (next: Layout) => {
    keepLayout(view, next);
    setLayout(next);
  };

  const genresData = useQuery<{ genres: { name: string }[] }>(GENRES_Q);
  const librariesData = useQuery<{ libraries: { id: string; name: string }[] }>(LIBRARIES_Q);
  if (genresData.data) known.genres = genresData.data.genres.map((g) => g.name);
  if (librariesData.data) known.libraries = librariesData.data.libraries;
  else if (noLibraries(librariesData.error)) known.libraries = [];
  const { genres, libraries } = known;

  // what the address asks for that the catalog has
  const effective = effectiveFilter(asked, { genres, libraries });
  const filter = gapless ? { ...effective, gaps: '' } : effective;
  // the column and the filter library, and the filter file, show once the
  // catalog has libraries
  const withLibraries = !!libraries?.length;
  // a library or a file in the address is asked only once the libraries say
  // whether it is one, and a genre once the genres do
  const needsLibraries = !!(asked.library || asked.file) && libraries === null;
  const ready = !needsLibraries && !(asked.genre && genres === null && !genresData.error);

  const change = (f: TitlesFilter, s: TitlesSort) => setParams(titlesParamsOf(f, s), { replace: true, state: loc.state });
  const set = (key: keyof TitlesFilter) => (value: string) => change({ ...filter, [key]: value }, sort);
  // every filter and the search off, as the filter bar's clear all and the
  // empty state's clear filters do; the sort stays
  const clearFilters = () => change(NO_TITLES_FILTER, sort);
  const sortBy = (next: DataTableSort) => {
    const key = VIEW_SORTS[view].find((k) => SORT_COLUMNS[k] === next.columnId);
    if (key) change(filter, { sort: key, dir: next.direction === 'ascending' ? 'asc' : 'desc' });
  };

  // ---- the rows

  const vars = titlesVariables(view, filter, sort);
  const filtering = filtered(filter);
  const refetchLibraries = librariesData.refetch;

  const reader: ReadPage<TitleRow> = async ({ first, after }) => {
    const ask = (lists: boolean) =>
      gqlRef.current<{ titles: { total: number; nextCursor: string | null; rows: TitleRow[] }; all?: { total: number } }>(lists ? SERIES_TITLES_Q : TITLES_Q, {
        ...(lists ? vars : withoutGaps(vars)),
        first,
        after,
        filtered: filtering && !after,
      });
    const lists = view === 'series' && !gaplessRef.current;
    let d;
    try {
      d = await ask(lists);
    } catch (e) {
      if (!lists || !noGaps(e instanceof Error ? e.message : null)) throw e;
      gaplessRef.current = true;
      setGapless(true);
      d = await ask(false);
    }
    return { rows: d.titles.rows, total: d.titles.total, nextCursor: d.titles.nextCursor, all: after ? undefined : (d.all?.total ?? null) };
  };

  const linkSelector = posters ? '.kat__card' : 'tbody a';
  const { list, paged, current, key, more, retryMore, retryRead, table, showMore, readAgain } = usePagedList<TitleRow, typeof vars>({
    idOf: (r) => r.id,
    // a cursor refused: from the top
    refused: (e) => codeOf(e) === 'BAD_CURSOR',
    reread: refetchLibraries,
    vars,
    ready,
    reader,
    // the search once the typing stops
    wait: (before) => (before.search !== vars.search && JSON.stringify({ ...before, search: null }) === JSON.stringify({ ...vars, search: null }) ? 300 : 0),
    links: linkSelector,
    kept: back,
  });
  // a title deleted from its page while the admin was already here
  useEffect(() => titleDeleted.subscribe(() => list.refresh()), [list]);

  // ---- the place in the list, kept for the way back from a title

  const root = useRef<HTMLDivElement>(null);
  // a list that says what was deleted starts at its top, where it says so
  const open = useListPlace<TitleRow>(view, list, root, back, !!deleted);

  // when the rows on the screen were last read
  const loadedAt = useRef(Date.now());
  useEffect(() => {
    if (paged.read && !paged.reading && !paged.error) loadedAt.current = Date.now();
  }, [paged.read, paged.reading, paged.error, paged.rows]);

  // a box too narrow, at this text size, for the poster beside a title, and
  // one too narrow for three columns
  const [posterBox, posterless] = useNarrow(TITLES_POSTER_REM);
  const [columnBox, narrow] = useNarrow(TITLES_NARROW_REM);
  // a box in which the columns that move first, and sort, are folded: the
  // table's edge, as the design system rounds it
  const popin = gaps ? SERIES_GAPS_POPIN : TITLES_POPIN;
  const [sortBox, folded] = useNarrow((popin.low + 0.5) / 16);
  const tableRef = useCallback(
    (el: HTMLDivElement | null) => {
      table.current = el;
      posterBox(el);
      columnBox(el);
      sortBox(el);
    },
    [table, posterBox, columnBox, sortBox],
  );

  // ---- download CSV

  const download = useDownload();
  const outcome = useOutcome();
  const [saving, setSaving] = useState(false);
  async function saveCsv() {
    setSaving(true);
    try {
      await outcome.attempt(couldnt('download', 'the CSV'), async () => {
        await download(titlesCsvUrl(KATALOG_BASE, vars), `${view}.csv`);
        return { done: true, text: '' };
      });
    } finally {
      setSaving(false);
    }
  }

  // ---- what is drawn

  const rows = paged.rows;
  const failed = paged.error;
  const { count, footer } = listNumbers(paged, { current, older: false, filtering });
  const from: ListHandOver = { view, list: loc.search };

  // the columns that fold first, then second, drop under the title as the
  // table narrows (TITLES_POPIN); title, type and status stay, unless the box
  // is too narrow for them at this text size (TITLES_NARROW_REM)
  const stays = narrow ? ('medium' as const) : ('high' as const);
  const columns: DataTableColumn<TitleRow>[] = [
    {
      id: 'title',
      header: W.title,
      importance: 'high',
      // the poster and the title in one cell, so what drops under the row
      // drops under the title; the title a real link: reachable by keyboard,
      // and it opens in a new tab
      cell: (r) => (
        <span className="kat__titlewithposter">
          {!posterless && <Thumb url={r.posterUrl} />}
          <Link className={gaps ? wordsClass(r.title) : 'kat__break'} to={`/item/${r.id}`} state={from} data-title={r.id} onClick={() => open(r.id)}>
            {r.title}
          </Link>
        </span>
      ),
    },
    ...(view === 'other' ? [{ id: 'type', header: W.type, importance: stays, sortable: false, cell: (r: TitleRow) => <Badge>{r.type}</Badge> }] : []),
    { id: 'year', header: W.year, align: 'right', importance: 'medium', firstSortDirection: 'descending', cell: (r) => r.year ?? '—' },
    ...(withLibraries && view !== 'series'
      ? [{ id: 'library', header: W.library, importance: 'medium' as const, sortable: false, cell: (r: TitleRow) => <span className="kat__break">{r.inLibrary?.name ?? '—'}</span> }]
      : []),
    ...(view === 'series' ? seriesColumns(gaps) : []),
    ...(view === 'other' ? [] : [{ id: 'match', header: W.match, importance: 'medium' as const, sortable: false, cell: (r: TitleRow) => <span className="kat__nowrap">{matchText(r.match)}</span> }]),
    ...(view === 'series' ? [] : diskColumns),
    {
      id: 'status',
      header: W.status,
      importance: stays,
      sortable: false,
      cell: (r) => {
        const s = statusShown(r.catalogStatus, r.type);
        return <Status state={s.state} text={s.text} />;
      },
    },
    { id: 'added', header: W.added, importance: 'low', firstSortDirection: 'descending', cell: (r) => <DateCell value={r.createdAt} /> },
  ];

  const select = (id: keyof TitlesFilter, label: string, options: { label: string; value: string }[], param: string = id): FilterDef => ({
    type: 'select',
    id: param,
    label,
    value: filter[id],
    onChange: set(id),
    options,
  });
  const has = (id: keyof TitlesFilter) => VIEW_FILTERS[view].includes(id) && (id !== 'gaps' || gaps);
  const filters: FilterDef[] = [
    ...(has('type') ? [select('type', W.type, TYPE_OPTIONS)] : []),
    select('genre', W.genre, [all, ...(genres ?? []).map((g) => ({ label: g, value: g }))]),
    select('year', W.year, yearOptions(filter.year)),
    ...(withLibraries ? [select('library', W.library, [all, ...libraries!.map((l) => ({ label: l.name, value: l.id }))])] : []),
    ...(has('match') ? [select('match', W.match, MATCH_OPTIONS)] : []),
    ...(has('gaps') ? [select('gaps', M.missing, GAPS_OPTIONS)] : []),
    ...(has('hasOriginal') ? [select('hasOriginal', W.hasOriginal, HAS_ORIGINAL_OPTIONS, 'original')] : []),
    ...(withLibraries ? [select('file', W.file, FILE_OPTIONS)] : []),
  ];

  // a shared link's library or file, while the libraries can't be read: the
  // list asked for can't be shown
  const unread = needsLibraries && librariesData.error ? librariesData.error : null;
  const loading = !unread && !failed && (paged.of === null || (!paged.read && rows.length === 0));
  const loadingShown = useAfter(loading);
  const nothing = !loading && current && paged.read && rows.length === 0 && paged.reading === null;

  const empty = filtering ? (
    <EmptyState
      illustration="search"
      size="sm"
      headingLevel={3}
      title={W.noMatches}
      actions={
        <Button size="sm" onClick={clearFilters}>
          {W.clearFilters}
        </Button>
      }
    />
  ) : (
    <EmptyState
      illustration="empty"
      size="sm"
      headingLevel={3}
      title={words.none}
      actions={
        <TextLink className="kat__more-link" href={adminViewHref(BASE_NOSLASH, 'scans')}>
          {W.openScans}
        </TextLink>
      }
    />
  );

  const listTable = (of: readonly TitleRow[], busy: boolean) => (
    <DataTable
      columns={columns}
      rows={[...of]}
      rowKey={(r) => r.id}
      aria-label={words.heading}
      popinBelow={popin}
      dense
      manualSort
      sort={{ columnId: SORT_COLUMNS[sort.sort], direction: sort.dir === 'asc' ? 'ascending' : 'descending' }}
      onSortChange={sortBy}
      loading={busy}
      empty={nothing ? empty : undefined}
    />
  );

  const switchButton = (to: Layout, label: string, icon: typeof Rows3) => {
    const Icon = icon;
    const on = layout === to;
    return (
      <Button variant="ghost" size="sm" className={on ? 'kat__switch kat__switch--on' : 'kat__switch'} aria-pressed={on} leading={<Icon size={14} />} onClick={() => show(to)}>
        {label}
      </Button>
    );
  };

  return (
    <div className="kat__view" ref={root}>
      {deleted && <Deleted notice={deleted} onDismiss={() => nav({ pathname: loc.pathname, search: loc.search }, { replace: true, state: null })} />}
      <Heading level={2}>{words.heading}</Heading>
      {/* the design system's filter bar: the search, the facets, clear all
          and the count of all that match; on a narrow screen the facets fold
          behind "filters" */}
      <FilterBar
        search={{ value: asked.search, onChange: set('search'), placeholder: words.search, label: W.search }}
        filters={filters}
        onClearAll={clearFilters}
        resultCount={count}
      />
      {/* where a column that sorts is folded under the title, and always with
          posters, the sort is picked beside the toolbar, each sort in its
          first direction. It is outside the toolbar: a toolbar has one tab
          stop, and a select takes the arrow keys that would leave it */}
      <div className="kat__tools">
        {(posters || folded) && (
          <SortSelect
            value={sort.sort}
            options={VIEW_SORTS[view].filter((s) => s !== 'gaps' || gaps).map((value) => ({ value, label: SORT_WORDS[value] }))}
            onPick={(by) => change(filter, { sort: by, dir: firstDir(by) })}
          />
        )}
        <Toolbar label={words.heading}>
          {view !== 'other' && switchButton('table', W.table, Rows3)}
          {view !== 'other' && switchButton('posters', W.posters, LayoutGrid)}
          <Button
            variant="ghost"
            size="sm"
            className="kat__download"
            leading={<Download size={14} />}
            loading={saving}
            disabled={!ready || (current && paged.total === 0)}
            onClick={() => void saveCsv()}
          >
            {W.download} <KeepCase>CSV</KeepCase>
          </Button>
        </Toolbar>
      </div>
      {outcome.banner}

      {failed && paged.read && <Stale since={loadedAt.current} error={failed} retryRef={retryRead} onRetry={() => readAgain(() => list.refresh())} />}
      {unread ? (
        <CouldNot what={words.what} error={unread} onRetry={librariesData.refetch} />
      ) : failed && !paged.read ? (
        <CouldNot what={words.what} error={failed} retryRef={retryRead} onRetry={() => readAgain(() => list.show(key, reader))} />
      ) : loading ? (
        loadingShown && (
          <div>
            <span className="nc-sr-only" role="status">
              {words.loading}
            </span>
            {posters ? (
              <div className="kat__page-state">
                <Spinner />
              </div>
            ) : (
              listTable([], true)
            )}
          </div>
        )
      ) : (
        <div ref={tableRef} className="kat__listbox">
          {posters ? (
            nothing ? (
              empty
            ) : (
              <Posters rows={rows} label={words.heading} from={from} busy={!current || paged.reading !== null} onOpen={open} />
            )
          ) : (
            listTable(rows, !current || paged.reading !== null)
          )}
        </div>
      )}

      <ListFooter footer={footer} what={words.what} loading={paged.moreAsked} error={paged.moreError} moreRef={more} retryRef={retryMore} onMore={showMore} />
    </div>
  );
}

// A row's poster, fetched with the bearer token (see useArtwork) once the row
// comes near the viewport: a list loads the posters it shows, not every one at
// once. Until then, and without a poster, an empty frame.
function Thumb({ url }: { url: string | null }) {
  const frame = useRef<HTMLDivElement>(null);
  const src = useArtwork(useSeen(frame) ? url : null);
  if (!src) return <div ref={frame} className="kat__poster" />;
  return (
    <img
      className="kat__poster"
      src={src}
      alt=""
      onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')}
    />
  );
}

// Deleted says what the last delete removed, and the errors it met, in a
// banner that stays until the admin dismisses it: a warning where the
// delete met errors.
export function Deleted({ notice, onDismiss }: { notice: DeletionNotice; onDismiss: () => void }) {
  // the title and what had the focus are gone: it goes to what is said, once
  // the dialog that was left has let go of it
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => box.current?.focus({ preventScroll: true }), 0);
    return () => clearTimeout(t);
  }, []);
  return (
    <div ref={box} className="kat__notice-box" tabIndex={-1}>
      <Banner className="kat__notice" state={notice.errors.length ? 'warning' : 'success'} live="polite" onDismiss={onDismiss}>
        <span className="kat__line">deleted “{notice.title}”</span>
        <span className="kat__line kat__muted">{notice.summary}</span>
        {notice.errors.map((e, i) => (
          <span key={i} className="kat__line">
            {e}
          </span>
        ))}
      </Banner>
    </div>
  );
}
