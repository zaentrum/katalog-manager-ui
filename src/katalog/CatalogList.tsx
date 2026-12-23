import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { DataTable, Badge, Banner, Button, DateCell, EmptyState, Field, FilterBar, Heading, KeepCase, Select, Status, Text, TextLink, Toolbar } from '@nalet/design-system';
import type { DataTableColumn, DataTableSort, FilterDef } from '@nalet/design-system';
import { Download } from 'lucide-react';
import { TITLES_NARROW_REM, TITLES_POPIN, TITLES_POSTER_REM } from './tables';
import { useNarrow } from '../lib/useNarrow';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  NO_TITLES_FILTER,
  TITLE_TYPES,
  filtered,
  firstDir,
  titlesFilterOf,
  titlesParamsOf,
  titlesSortOf,
  type ListHandOver,
  type TitleSortKey,
  type TitlesFilter,
  type TitlesSort,
} from '../lib/apps';
import { useArtwork, useSeen } from '../lib/artwork';
import { useQuery } from '../lib/useQuery';
import { KATALOG_BASE, useGql } from '../lib/gql';
import { useCatalogStream, debounced } from '../lib/stream';
import { codeOf } from '../lib/errors';
import { useDownload } from '../lib/download';
import { HAS_ORIGINAL_OPTIONS, LIST_Q, LIST_Q_UNSIZED, listVariables, withoutSizes, yearOptions } from './catalog';
import { LIBRARIES_Q, ITEMS_MOST, TITLES_Q, effectiveFilter, matchText, noLibraries, noTitles, shownOf, titlesCount, titlesCsvUrl, titlesVariables, type TitleRow } from './titles';
import { PAGE_ROWS, PagedList, type ReadPage } from './paged';
import { fmtCount } from './numbers';
import { sizeText } from './compliance';
import { noticeFrom, type DeletionNotice } from './deletion';
import { titleDeleted } from './outcome';
import { statusState } from './status';
import { adminViewHref, episodeStateText } from './processing';
import { BASE_NOSLASH } from '../lib/basepath';
import { CouldntLoad, Loading, ReadFailed } from './States';
import { useOutcome } from './useOutcome';
import { TITLES_WORDS as W, couldnt } from './words';

const GENRES_Q = `{ genres { name } }`;

const TYPE_OPTIONS = [{ label: W.all, value: '' }, ...TITLE_TYPES.map((t) => ({ label: t as string, value: t as string }))];
const MATCH_OPTIONS = [
  { label: W.all, value: '' },
  { label: W.matched, value: 'matched' },
  { label: W.notMatched, value: 'not-matched' },
  { label: W.byHand, value: 'by-hand' },
];
const FILE_OPTIONS = [
  { label: W.all, value: '' },
  { label: W.gone, value: 'gone' },
];

// the columns that sort on the server, by the name each has in the address
const SORT_COLUMNS: Record<TitleSortKey, string> = { title: 'title', year: 'year', original: 'originalBytes', package: 'packageBytes', added: 'added' };
// the same five, by the columns' names, for the select of a narrow box
const SORT_OPTIONS = (Object.keys(SORT_COLUMNS) as TitleSortKey[]).map((key) => ({ value: key, label: W[key] }));

// What each item has on disk: whether it has an original, badged as the
// packaged column badges its state, a word either way, '—' only where
// katalog-manager says nothing (a series, a season, an album), and the sizes
// of its originals and of its package as the rules view writes sizes, numbers
// to the right in figures of one width, '—' for none.
const sizeColumns: DataTableColumn<TitleRow>[] = [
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
  {
    id: 'originalBytes',
    header: W.original,
    align: 'right',
    importance: 'low',
    firstSortDirection: 'descending',
    cell: (r) => <span className="kat__num">{sizeText(r.originalBytes)}</span>,
  },
  {
    id: 'packageBytes',
    header: W.package,
    align: 'right',
    importance: 'low',
    firstSortDirection: 'descending',
    cell: (r) => <span className="kat__num">{sizeText(r.packageBytes)}</span>,
  },
];

export function CatalogList() {
  const nav = useNavigate();
  // What the item page just deleted, if it did (see ItemDetail's delete).
  const loc = useLocation();
  const deleted = noticeFrom(loc.state);
  const gql = useGql();
  // the latest fetcher: a silent renew of the token does not read the list again
  const gqlRef = useRef(gql);
  gqlRef.current = gql;

  // the search, the filters and the sort are in the address, so a list can be
  // linked to and comes back with a reload and the back button; a change
  // replaces the address, it adds no step to the history
  const [params, setParams] = useSearchParams();
  const asked = titlesFilterOf(params);
  const sort = titlesSortOf(params);

  // A katalog-manager older than titles refuses it: the list is then the one
  // it has, items, the newest, without a sort, a next page, library, match,
  // added or a CSV. Every read asks titles first, so an updated one is used
  // at once. One older than the sizes is read without them too.
  const [older, setOlder] = useState(false);
  const [sized, setSized] = useState(true);
  const sizedRef = useRef(sized);

  const genresData = useQuery<{ genres: { name: string }[] }>(GENRES_Q);
  const librariesData = useQuery<{ libraries: { id: string; name: string }[] }>(LIBRARIES_Q);
  const genres = genresData.data ? genresData.data.genres.map((g) => g.name) : null;
  const libraries = librariesData.data?.libraries ?? (noLibraries(librariesData.error) ? [] : null);

  // what the address asks for that the catalog has
  const filter = effectiveFilter(asked, { genres, libraries, older });
  // the column and the filter library, and the filter file, show once the
  // catalog has libraries
  const withLibraries = !older && !!libraries?.length;
  // what is asked of titles; an older katalog-manager takes what it knows of
  // it, so the list's question stays the same while that changes
  const question = effectiveFilter(asked, { genres, libraries, older: false });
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
    const key = (Object.keys(SORT_COLUMNS) as TitleSortKey[]).find((k) => SORT_COLUMNS[k] === next.columnId);
    if (key) change(filter, { sort: key, dir: next.direction === 'ascending' ? 'asc' : 'desc' });
  };

  // ---- the rows

  const vars = titlesVariables(question, sort);
  const filtering = filtered(filter);
  const key = JSON.stringify(vars);
  const refetchLibraries = librariesData.refetch;
  const [list] = useState(
    () =>
      new PagedList<TitleRow>(
        (r) => r.id,
        // a cursor refused, or a next page asked of one without titles: from
        // the top
        (e) => codeOf(e) === 'BAD_CURSOR' || noTitles(e instanceof Error ? e.message : String(e)),
        refetchLibraries,
      ),
  );
  const paged = useSyncExternalStore(list.subscribe, list.snapshot, list.snapshot);

  const readTitles: ReadPage<TitleRow> = async ({ first, after }) => {
    const d = await gqlRef.current<{ titles: { total: number; nextCursor: string | null; rows: TitleRow[] }; all?: { total: number } }>(TITLES_Q, {
      ...vars,
      first,
      after,
      filtered: filtered(question) && !after,
    });
    return { rows: d.titles.rows, total: d.titles.total, nextCursor: d.titles.nextCursor, all: after ? undefined : (d.all?.total ?? null) };
  };
  // one answer holds all an older katalog-manager gives
  const readItems: ReadPage<TitleRow> = async () => {
    const read = async () => {
      if (sizedRef.current) {
        try {
          return await gqlRef.current<{ items: TitleRow[] }>(LIST_Q, listVariables(question, true));
        } catch (e) {
          if (!withoutSizes(e instanceof Error ? e.message : String(e))) throw e;
          sizedRef.current = false;
          setSized(false);
        }
      }
      return gqlRef.current<{ items: TitleRow[] }>(LIST_Q_UNSIZED, listVariables(question, false));
    };
    const { items } = await read();
    return { rows: items, total: items.length < ITEMS_MOST ? items.length : null, nextCursor: null };
  };
  // titles, else the list an older katalog-manager has
  const reader: ReadPage<TitleRow> = async (ask) => {
    try {
      const page = await readTitles(ask);
      setOlder(false);
      sizedRef.current = true;
      setSized(true);
      return page;
    } catch (e) {
      if (ask.after || !noTitles(e instanceof Error ? e.message : String(e))) throw e;
      const page = await readItems(ask);
      setOlder(true);
      return page;
    }
  };

  // another question reads from the top; the search once the typing stops
  const shown = useRef<{ key: string; vars: typeof vars } | null>(null);
  useEffect(() => {
    // asked already: a letter typed and taken back keeps the rows
    if (!ready || shown.current?.key === key) return;
    const before = shown.current?.vars;
    const typing = !!before && before.search !== vars.search && JSON.stringify({ ...before, search: null }) === JSON.stringify({ ...vars, search: null });
    const t = setTimeout(
      () => {
        shown.current = { key, vars };
        list.show(key, reader);
      },
      typing ? 300 : 0,
    );
    return () => clearTimeout(t);
    // the key says what is asked
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready, list]);
  useEffect(
    () => () => {
      list.stop();
      shown.current = null;
    },
    [list],
  );

  // Live refresh: the rows shown are read again, and the libraries with them,
  // so new and updated titles appear without a reload (debounced: one read per
  // pipeline burst). With no list read yet, only the libraries are.
  const refresh = useMemo(
    () => debounced(() => (shown.current ? list.refresh() : refetchLibraries()), 1200),
    [list, refetchLibraries],
  );
  useCatalogStream(refresh);
  // a title deleted from its page while the admin was already here
  useEffect(() => titleDeleted.subscribe(() => list.refresh()), [list]);

  // A button that reads loses the focus: "show more" is disabled while its
  // page is read, and "try again" goes. The focus goes back to "show more",
  // or once every row is there to the first row that came; after a failure to
  // "try again", and after its success to the first new row.
  const more = useRef<HTMLButtonElement>(null);
  const retryMore = useRef<HTMLButtonElement>(null);
  const retryRead = useRef<HTMLButtonElement>(null);
  const table = useRef<HTMLDivElement | null>(null);
  // a box too narrow, at this text size, for the poster beside a title, and
  // one too narrow for three columns
  const [posterBox, posterless] = useNarrow(TITLES_POSTER_REM);
  const [columnBox, narrow] = useNarrow(TITLES_NARROW_REM);
  // a box in which the columns that move first, and sort, are folded: the
  // table's edge, as the design system rounds it
  const [sortBox, folded] = useNarrow((TITLES_POPIN.low + 0.5) / 16);
  const tableRef = useCallback(
    (el: HTMLDivElement | null) => {
      table.current = el;
      posterBox(el);
      columnBox(el);
      sortBox(el);
    },
    [posterBox, columnBox, sortBox],
  );
  // the button pressed, and the first row its read brings
  const pressed = useRef<{ what: 'more' | 'again'; from: number } | null>(null);
  useEffect(() => {
    const p = pressed.current;
    if (!p || paged.moreAsked || paged.reading === 'more' || paged.reading === 'first' || (p.what === 'again' && paged.reading)) return;
    pressed.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const row = table.current?.querySelectorAll<HTMLElement>('tbody a')[p.from];
    const to = paged.moreError ? retryMore.current : paged.error ? retryRead.current : p.what === 'more' ? (more.current ?? row) : row;
    to?.focus();
  }, [paged.moreAsked, paged.reading, paged.moreError, paged.error]);
  // "show more", its try again, and the try again of a read from the top
  const showMore = (what: 'more' | 'again') => {
    pressed.current = { what, from: paged.rows.length };
    list.more();
  };
  const readAgain = (read: () => void) => {
    pressed.current = { what: 'again', from: 0 };
    read();
  };

  // ---- download CSV

  const download = useDownload();
  const outcome = useOutcome();
  const [saving, setSaving] = useState(false);
  async function saveCsv() {
    setSaving(true);
    try {
      await outcome.attempt(couldnt('download', 'the CSV'), async () => {
        await download(titlesCsvUrl(KATALOG_BASE, vars), 'titles.csv');
        return { done: true, text: '' };
      });
    } finally {
      setSaving(false);
    }
  }

  // ---- what is drawn

  const current = paged.of === key;
  const rows = paged.rows;
  const failed = paged.error;
  // how many match, the one number the filter bar and the footer give: no
  // fewer than the rows shown, where a title removed since is still among them
  const matching = paged.total === null ? null : Math.max(paged.total, rows.length);
  const ofAll = paged.all === null ? null : Math.max(paged.all, matching ?? 0);
  const read = current && paged.read && rows.length > 0;
  // an older katalog-manager gives no count past the rows of one answer
  const footer = !read
    ? null
    : matching !== null
      ? shownOf(rows.length, matching, !!paged.next, PAGE_ROWS)
      : older
        ? { shown: W.newest(fmtCount(rows.length)), more: null }
        : null;

  // the columns that fold first, then second, drop under the title as the
  // table narrows (TITLES_POPIN); title, type and status stay, unless the box
  // is too narrow for the three at this text size (TITLES_NARROW_REM)
  const stays = narrow ? ('medium' as const) : ('high' as const);
  const columns: DataTableColumn<TitleRow>[] = [
    {
      id: 'title',
      header: W.title,
      importance: 'high',
      sortable: !older,
      // the poster and the title in one cell, so what drops under the row
      // drops under the title; the title a real link: reachable by keyboard,
      // and it opens in a new tab
      cell: (r) => (
        <span className="kat__titlewithposter">
          {!posterless && <Thumb url={r.posterUrl} />}
          <Link className="kat__break" to={`/item/${r.id}`} state={{ list: loc.search } satisfies ListHandOver}>
            {r.title}
          </Link>
        </span>
      ),
    },
    { id: 'type', header: W.type, importance: stays, sortable: false, cell: (r) => <Badge>{r.type}</Badge> },
    { id: 'year', header: W.year, align: 'right', importance: 'medium', sortable: !older, firstSortDirection: 'descending', cell: (r) => r.year ?? '—' },
    ...(withLibraries
      ? [{ id: 'library', header: W.library, importance: 'medium' as const, sortable: false, cell: (r: TitleRow) => <span className="kat__break">{r.inLibrary?.name ?? '—'}</span> }]
      : []),
    ...(older ? [] : [{ id: 'match', header: W.match, importance: 'medium' as const, sortable: false, cell: (r: TitleRow) => <span className="kat__nowrap">{matchText(r.match)}</span> }]),
    ...(sized ? sizeColumns.map((c) => (older ? { ...c, sortable: false } : c)) : []),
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
    {
      id: 'status',
      header: W.status,
      importance: stays,
      sortable: false,
      cell: (r) => {
        const s = r.overallStatus?.overallStatus ?? 'unknown';
        return <Status state={statusState(s)} text={episodeStateText(s)} />;
      },
    },
    ...(older ? [] : [{ id: 'added', header: W.added, importance: 'low' as const, firstSortDirection: 'descending' as const, cell: (r: TitleRow) => <DateCell value={r.createdAt} /> }]),
  ];

  const select = (id: keyof TitlesFilter, label: string, options: { label: string; value: string }[], param: string = id): FilterDef => ({
    type: 'select',
    id: param,
    label,
    value: filter[id],
    onChange: set(id),
    options,
  });
  const filters: FilterDef[] = [
    select('type', W.type, TYPE_OPTIONS),
    select('genre', W.genre, [{ label: W.all, value: '' }, ...(genres ?? []).map((g) => ({ label: g, value: g }))]),
    select('year', W.year, yearOptions(filter.year)),
    ...(withLibraries ? [select('library', W.library, [{ label: W.all, value: '' }, ...libraries!.map((l) => ({ label: l.name, value: l.id }))])] : []),
    ...(older ? [] : [select('match', W.match, MATCH_OPTIONS)]),
    ...(sized ? [select('hasOriginal', W.hasOriginal, HAS_ORIGINAL_OPTIONS, 'original')] : []),
    ...(withLibraries ? [select('file', W.file, FILE_OPTIONS)] : []),
  ];

  // a shared link's library or file, while the libraries can't be read: the
  // list asked for can't be shown
  const unread = needsLibraries && librariesData.error ? librariesData.error : null;
  const loading = !unread && !failed && paged.of === null;

  return (
    <div className="kat__view">
      {deleted && (
        <Deleted
          notice={deleted}
          onDismiss={() => nav({ pathname: loc.pathname, search: loc.search }, { replace: true, state: null })}
        />
      )}
      <Heading level={2}>{W.heading}</Heading>
      {/* the design system's filter bar: the search, the facets, clear all
          and the count of all that match; on a narrow screen the facets fold
          behind "filters". The year is a select: the bar counts and clears
          its facets only */}
      <FilterBar
        search={{ value: asked.search, onChange: set('search'), placeholder: W.searchPlaceholder, label: W.search }}
        filters={filters}
        onClearAll={clearFilters}
        resultCount={current && paged.read ? titlesCount(matching, ofAll, filtering) : undefined}
      />
      {/* every title the filters match, in the table's order, as a CSV; an
          older katalog-manager writes none. Where a column that sorts is
          folded under the title, the sort is picked beside it, each column in
          its first direction */}
      {!older && (
        <div className={folded ? 'kat__tools' : undefined}>
          {/* drawn as part of the bar, but outside the toolbar: a toolbar has
              one tab stop, and a select takes the arrow keys that would leave
              it */}
          {folded && (
            <Field label={W.sort} className="kat__sort">
              <Select
                selectSize="sm"
                value={sort.sort}
                options={SORT_OPTIONS}
                onChange={(e) => {
                  const key = e.target.value as TitleSortKey;
                  change(filter, { sort: key, dir: firstDir(key) });
                }}
              />
            </Field>
          )}
          <Toolbar label={W.heading}>
            <Button variant="ghost" size="sm" leading={<Download size={14} />} loading={saving} disabled={!ready || (current && paged.total === 0)} onClick={() => void saveCsv()}>
              {W.download} <KeepCase>CSV</KeepCase>
            </Button>
          </Toolbar>
        </div>
      )}
      {outcome.banner}

      {failed && paged.read && <ReadFailed what="the titles" error={failed} retryRef={retryRead} onRetry={() => readAgain(() => list.refresh())} />}
      {unread ? (
        <CouldntLoad what="the titles" error={unread} onRetry={librariesData.refetch} />
      ) : failed && !paged.read ? (
        <CouldntLoad what="the titles" error={failed} retryRef={retryRead} onRetry={() => readAgain(() => list.show(key, reader))} />
      ) : loading || (!paged.read && rows.length === 0) ? (
        <Loading what="Loading the titles" />
      ) : (
        <div ref={tableRef}>
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id}
            aria-label="titles"
            popinBelow={TITLES_POPIN}
            dense
            manualSort={!older}
            sort={older ? null : { columnId: SORT_COLUMNS[sort.sort], direction: sort.dir === 'asc' ? 'ascending' : 'descending' }}
            onSortChange={sortBy}
            loading={!current || paged.reading !== null}
            empty={
              !current ? undefined : filtering ? (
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
                  title={W.noTitles}
                  actions={
                    <TextLink className="kat__more-link" href={adminViewHref(BASE_NOSLASH, 'scans')}>
                      {W.openScans}
                    </TextLink>
                  }
                />
              )
            }
          />
        </div>
      )}

      {/* the rows shown of all that match, and the next page: after a page
          that failed, the banner with its try again takes the button's place */}
      {footer && (
        <div className="kat__more">
          <Text variant="dim">{footer.shown}</Text>
          {footer.more && !paged.moreError && (
            <Button
              ref={more}
              size="sm"
              loading={paged.moreAsked}
              onClick={() => showMore('more')}
            >
              {footer.more}
            </Button>
          )}
        </div>
      )}
      {footer && paged.moreError && <ReadFailed action="load" what="the titles" error={paged.moreError} retryRef={retryMore} onRetry={() => showMore('again')} />}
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
function Deleted({ notice, onDismiss }: { notice: DeletionNotice; onDismiss: () => void }) {
  return (
    <Banner className="kat__notice" state={notice.errors.length ? 'warning' : 'success'} live="polite" onDismiss={onDismiss}>
      <span className="kat__line">deleted “{notice.title}”</span>
      <span className="kat__line kat__muted">{notice.summary}</span>
      {notice.errors.map((e, i) => (
        <span key={i} className="kat__line">
          {e}
        </span>
      ))}
    </Banner>
  );
}
