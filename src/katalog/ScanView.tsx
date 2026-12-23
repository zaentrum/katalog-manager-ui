import { useCallback, useEffect, useRef, useState } from 'react';
import { ActionMenu, Button, DataTable, DateCell, EmptyState, FilterBar, Heading, KeepCase, NumberCell, Status, Toolbar } from '@nalet/design-system';
import type { DataTableColumn, DataTableSort, FilterDef } from '@nalet/design-system';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '../lib/useQuery';
import { useGql } from '../lib/gql';
import { useNarrow } from '../lib/useNarrow';
import { codeOf } from '../lib/errors';
import { SCANS_NARROW_REM, SCANS_POPIN, OLDER_SCANS_POPIN } from './tables';
import { LIBRARIES_Q, noLibraries } from './titles';
import { LibraryScanFacts } from './LibraryScanFacts';
import {
  LIBRARY_SCANS_Q,
  LIBRARY_WATCH_Q,
  NO_SCANS_FILTER,
  SCANS_Q,
  SCAN_JOBS_Q,
  SCAN_LIBRARIES,
  SCAN_LIBRARY,
  TRIGGER_SCAN,
  effectiveScansFilter,
  noScans,
  scanState,
  scansFiltered,
  scansFilterOf,
  scansParamsOf,
  scansSortOf,
  scansStarted,
  scansVariables,
  type LibraryScans,
  type LibraryWatch,
  type ScanRow,
  type ScanSortKey,
  type ScansFilter,
  type ScansSort,
} from './scans';
import { scanStatusText } from './processing';
import { ONE_ANSWER_MOST, listNumbers } from './lists';
import type { ReadPage } from './paged';
import { usePagedList } from './usePagedList';
import { hidden } from '../lib/visible';
import { ListFooter, SortSelect } from './ListParts';
import { useOutcome } from './useOutcome';
import { CouldntLoad, Loading, ReadFailed } from './States';
import { SCANS_WORDS as W, couldnt } from './words';

/** How often the rows are read again while one of them is running: a scan that
 *  finds nothing new says nothing on the catalog's stream. */
export const SCAN_REREAD_MS = 10_000;

const BY_OPTIONS = [
  { label: W.all, value: '' },
  { label: W.anAdmin, value: 'admin' },
  { label: W.theSchedule, value: 'schedule' },
  { label: W.aFileChange, value: 'watch' },
];
const STATE_OPTIONS = [
  { label: W.all, value: '' },
  { label: W.running, value: 'running' },
  { label: W.done, value: 'done' },
  { label: W.failed, value: 'failed' },
];
const CHANGES_OPTIONS = [
  { label: W.all, value: '' },
  { label: W.withChanges, value: '1' },
];

// the columns that sort on the server, by the name each has in the address
const SORT_COLUMNS: Record<ScanSortKey, string> = { when: 'when', added: 'added', changed: 'changed', gone: 'gone', passed: 'passedOver', took: 'took' };
const SORT_OPTIONS: { value: ScanSortKey; label: string }[] = [
  { value: 'when', label: W.when },
  { value: 'added', label: W.added },
  { value: 'changed', label: W.changed },
  { value: 'gone', label: W.gone },
  { value: 'passed', label: W.passedOver },
  { value: 'took', label: W.took },
];

export function ScanView() {
  const gql = useGql();
  // the latest fetcher: a silent renew of the token does not read the list again
  const gqlRef = useRef(gql);
  gqlRef.current = gql;

  // the filters and the sort are in the address; a change replaces it
  const [params, setParams] = useSearchParams();
  const asked = scansFilterOf(params);
  const sort = scansSortOf(params);

  // A katalog-manager older than the list of scans refuses it: the list is
  // then the one it has, the newest scan jobs, without a filter, a sort or a
  // next page. A read asks scans first, so an updated one is used at once;
  // only the timer's re-read of an older one asks its scan jobs alone.
  const [older, setOlder] = useState(false);
  const olderRef = useRef(older);
  olderRef.current = older;
  // true while the timer asks for a read
  const timed = useRef(false);
  const onlyJobs = () => timed.current && olderRef.current;

  const librariesData = useQuery<{ libraries: { id: string; name: string }[] }>(LIBRARIES_Q);
  const libraries = librariesData.data?.libraries ?? (noLibraries(librariesData.error) ? [] : null);
  const schedules = useQuery<{ libraries: LibraryScans[] }>(LIBRARY_SCANS_Q);
  const watches = useQuery<{ libraries: LibraryWatch[] }>(LIBRARY_WATCH_Q);
  const filter = effectiveScansFilter(asked, libraries);
  // a library in the address is asked only once the libraries say whether it
  // is one
  const needsLibraries = !!asked.library && libraries === null;

  const change = (f: ScansFilter, s: ScansSort) => setParams(scansParamsOf(f, s), { replace: true });
  const set = (key: keyof ScansFilter) => (value: string) => change({ ...filter, [key]: value }, sort);
  const clearFilters = () => change(NO_SCANS_FILTER, sort);
  const sortBy = (next: DataTableSort) => {
    const key = (Object.keys(SORT_COLUMNS) as ScanSortKey[]).find((k) => SORT_COLUMNS[k] === next.columnId);
    if (key) change(filter, { sort: key, dir: next.direction === 'ascending' ? 'asc' : 'desc' });
  };

  // ---- the rows

  const vars = scansVariables(filter, sort);
  const filtering = !older && scansFiltered(filter);

  const readScans: ReadPage<ScanRow> = async ({ first, after }) => {
    const d = await gqlRef.current<{ scans: { total: number; nextCursor: string | null; rows: ScanRow[] }; all?: { total: number } }>(SCANS_Q, {
      ...vars,
      first,
      after,
      filtered: scansFiltered(filter) && !after,
    });
    return { rows: d.scans.rows, total: d.scans.total, nextCursor: d.scans.nextCursor, all: after ? undefined : (d.all?.total ?? null) };
  };
  // one answer holds all an older katalog-manager gives
  const readJobs: ReadPage<ScanRow> = async () => {
    const { scanJobs } = await gqlRef.current<{ scanJobs: ScanRow[] }>(SCAN_JOBS_Q);
    return { rows: scanJobs, total: scanJobs.length < ONE_ANSWER_MOST ? scanJobs.length : null, nextCursor: null };
  };
  const reader: ReadPage<ScanRow> = async (ask) => {
    if (onlyJobs()) return readJobs(ask);
    try {
      const page = await readScans(ask);
      setOlder(false);
      return page;
    } catch (e) {
      if (ask.after || !noScans(e)) throw e;
      const page = await readJobs(ask);
      setOlder(true);
      return page;
    }
  };

  const { list, paged, current, key, more, retryMore, retryRead, table, showMore, readAgain } = usePagedList<ScanRow, typeof vars>({
    idOf: (r) => r.id,
    // a cursor refused, or a next page asked of one without scans: from the top
    refused: (e) => codeOf(e) === 'BAD_CURSOR' || noScans(e),
    reread: () => {
      if (onlyJobs()) return;
      librariesData.refetch();
      schedules.refetch();
      watches.refetch();
    },
    vars,
    ready: !needsLibraries,
    reader,
    links: 'tbody tr[data-nc-item]',
  });

  // a scan that runs is read again until it has ended, while the window is in
  // sight and no read is under way; back from out of sight the list is read
  // once, as every list is
  const running = paged.rows.some((r) => r.status === 'running');
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      if (hidden() || list.snapshot().reading) return;
      // refresh() asks reread and the reader before it returns
      timed.current = true;
      list.refresh();
      timed.current = false;
    }, SCAN_REREAD_MS);
    return () => clearInterval(t);
  }, [running, list]);

  // a library that is gone leaves the address too
  useEffect(() => {
    if (asked.library && libraries && !libraries.some((l) => l.id === asked.library)) change(filter, sort);
  });

  // a box too narrow, at this text size, for three columns, and one in which
  // the columns that move first, and sort, are folded
  const [columnBox, narrow] = useNarrow(SCANS_NARROW_REM);
  const [sortBox, folded] = useNarrow((SCANS_POPIN.low + 0.5) / 16);
  const tableRef = useCallback(
    (el: HTMLDivElement | null) => {
      table.current = el;
      columnBox(el);
      sortBox(el);
    },
    [table, columnBox, sortBox],
  );

  // ---- scan now

  // With one library it scans that one, with several it opens a menu of every
  // library and each by name; a library that is being scanned is not scanned
  // twice, its running scan is the answer. Where the libraries or the list of
  // scans can't be had, it is the scan of everything every katalog-manager has.
  const named = older ? [] : (libraries ?? []);
  const notYet = !older && libraries === null && !librariesData.error;
  const [busy, setBusy] = useState(false);
  const outcome = useOutcome();
  const tools = useRef<HTMLDivElement>(null);
  const pressedScan = useRef(false);
  async function scanNow(library: string | 'every' | null) {
    setBusy(true);
    pressedScan.current = true;
    try {
      const ok = await outcome.attempt(couldnt('start', 'the scan'), async () => {
        if (library === 'every') {
          const d = await gqlRef.current<{ scanLibraries: { id: string }[] }>(SCAN_LIBRARIES);
          return { done: true, text: scansStarted(d.scanLibraries.length) };
        }
        await gqlRef.current(library === null ? TRIGGER_SCAN : SCAN_LIBRARY, library === null ? undefined : { id: library });
        return { done: true, text: scansStarted(1) };
      });
      if (ok) list.refresh();
    } finally {
      setBusy(false);
    }
  }
  // a button that waits loses the focus: back to it once it can be pressed
  useEffect(() => {
    if (busy || !pressedScan.current) return;
    pressedScan.current = false;
    const bar = tools.current?.querySelector('[role="toolbar"]');
    const at = document.activeElement;
    if (!at || at === document.body || at === bar) bar?.querySelector('button')?.focus();
  }, [busy]);

  const one = () => void scanNow(named.length === 1 ? named[0].id : null);
  const choices = [
    { id: 'every', label: W.everyLibrary, onSelect: () => void scanNow('every') },
    // a library's name as it is written: a menu's words are lowercased
    ...named.map((l) => ({ id: `library-${l.id}`, label: <KeepCase>{l.name}</KeepCase>, onSelect: () => void scanNow(l.id) })),
  ];
  const menu = (className?: string) => <ActionMenu label={W.scanNow} buttonLabel={W.scanNow} items={choices} loading={busy} className={className} />;
  const actions = named.length > 1 ? [] : [{ id: 'scan', label: W.scanNow, emphasized: true, loading: busy, disabled: notYet, onSelect: one }];
  // in the empty state: the toolbar's is the view's one emphasized action
  const emptyButton =
    named.length > 1 ? (
      menu()
    ) : (
      <Button size="sm" loading={busy} disabled={notYet} onClick={one}>
        {W.scanNow}
      </Button>
    );

  // ---- what is drawn

  const rows = paged.rows;
  const failed = paged.error;
  const { count, footer } = listNumbers(paged, { current, older, filtering });

  // the columns that fold first, then second, drop under the date as the table
  // narrows; when, library and state stay, unless the box is too narrow for
  // the three at this text size
  const stays = narrow ? ('medium' as const) : ('high' as const);
  const state: DataTableColumn<ScanRow> = {
    id: 'state',
    header: W.state,
    importance: older ? 'high' : stays,
    sortable: false,
    cell: (r) => (
      <>
        <Status state={scanState(r.status)} text={scanStatusText(r.status)} />
        {r.status === 'failed' && r.errorMessage && <span className="kat__line kat__muted kat__break">{r.errorMessage}</span>}
      </>
    ),
  };
  const when: DataTableColumn<ScanRow> = {
    id: 'when',
    header: W.when,
    importance: 'high',
    sortable: !older,
    firstSortDirection: 'descending',
    cell: (r) => <DateCell value={r.startedAt} />,
  };
  const counted = (id: ScanSortKey, importance: 'medium' | 'low', header: string, value: (r: ScanRow) => number | null | undefined): DataTableColumn<ScanRow> => ({
    id: SORT_COLUMNS[id],
    header,
    wrapHeader: true,
    align: 'right',
    importance,
    firstSortDirection: 'descending',
    cell: (r) => <NumberCell value={value(r)} />,
  });
  const columns: DataTableColumn<ScanRow>[] = older
    ? [
        when,
        state,
        { id: 'files', header: W.files, align: 'right', importance: 'medium', sortable: false, cell: (r) => <NumberCell value={r.filesSeen} /> },
        { id: 'inserted', header: W.inserted, align: 'right', importance: 'low', sortable: false, cell: (r) => <NumberCell value={r.itemsInserted} /> },
        { id: 'updated', header: W.updated, align: 'right', importance: 'low', sortable: false, cell: (r) => <NumberCell value={r.itemsUpdated} /> },
      ]
    : [
        when,
        { id: 'library', header: W.library, importance: stays, sortable: false, cell: (r) => <span className="kat__break">{r.library?.name ?? '—'}</span> },
        {
          id: 'startedBy',
          header: W.startedBy,
          importance: 'medium',
          sortable: false,
          cell: (r) => (
            <>
              <span className="kat__break">{r.startedBy ?? '—'}</span>
              {r.scope === 'CHANGES' && <span className="kat__line kat__muted">{W.theChangedFiles}</span>}
            </>
          ),
        },
        state,
        counted('added', 'low', W.added, (r) => r.added),
        counted('changed', 'low', W.changed, (r) => r.changed),
        counted('gone', 'low', W.gone, (r) => r.gone),
        counted('passed', 'medium', W.passedOver, (r) => r.passedOver),
        { id: 'took', header: W.took, align: 'right', importance: 'low', firstSortDirection: 'descending', cell: (r) => <span className="kat__num">{r.took ?? '—'}</span> },
      ];

  const select = (id: keyof ScansFilter, label: string, options: { label: string; value: string }[]): FilterDef => ({
    type: 'select',
    id,
    label,
    value: filter[id],
    onChange: set(id),
    options,
  });
  const filters: FilterDef[] = [
    ...(libraries?.length ? [select('library', W.library, [{ label: W.all, value: '' }, ...libraries.map((l) => ({ label: l.name, value: l.id }))])] : []),
    select('by', W.startedBy, BY_OPTIONS),
    select('state', W.state, STATE_OPTIONS),
    select('changes', W.changes, CHANGES_OPTIONS),
  ];

  // the library the filter names, or the only one: what its scans do by
  // themselves
  const picked = filter.library ? named.find((l) => l.id === filter.library) : named.length === 1 ? named[0] : undefined;
  const scheduled = picked && schedules.data?.libraries.find((l) => l.id === picked.id);

  // a shared link's library, while the libraries can't be read: the list asked
  // for can't be shown
  const unread = needsLibraries && librariesData.error ? librariesData.error : null;
  const loading = !unread && !failed && paged.of === null;

  return (
    <div className="kat__view">
      <Heading level={2}>{W.heading}</Heading>
      {/* an older katalog-manager filters nothing and gives no count but of
          the rows it answers */}
      {!older && <FilterBar filters={filters} onClearAll={clearFilters} resultCount={count} />}
      {/* where a column that sorts is folded under the date, the sort is
          picked beside the toolbar */}
      <div ref={tools} className={folded && !older ? 'kat__tools' : undefined}>
        {folded && !older && <SortSelect value={sort.sort} options={SORT_OPTIONS} onPick={(key) => change(filter, { sort: key, dir: 'desc' })} />}
        <Toolbar label={W.heading} actions={actions}>
          {/* the design system's menu button has no emphasized kind of its own */}
          {named.length > 1 && menu('kat__scannow')}
        </Toolbar>
      </div>
      {outcome.banner}
      {picked && scheduled && <LibraryScanFacts name={picked.name} scans={scheduled} watch={watches.data?.libraries.find((l) => l.id === picked.id)} />}

      {failed && paged.read && <ReadFailed what="the scans" error={failed} retryRef={retryRead} onRetry={() => readAgain(() => list.refresh())} />}
      {unread ? (
        <CouldntLoad what="the scans" error={unread} onRetry={librariesData.refetch} />
      ) : failed && !paged.read ? (
        <CouldntLoad what="the scans" error={failed} retryRef={retryRead} onRetry={() => readAgain(() => list.show(key, reader))} />
      ) : loading || (!paged.read && rows.length === 0) ? (
        <Loading what="Loading the scans" />
      ) : (
        <div ref={tableRef}>
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id}
            aria-label="scans"
            popinBelow={older ? OLDER_SCANS_POPIN : SCANS_POPIN}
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
                <EmptyState illustration="empty" size="sm" headingLevel={3} title={W.noScans} actions={emptyButton} />
              )
            }
          />
        </div>
      )}
      <ListFooter footer={footer} what="the scans" loading={paged.moreAsked} error={paged.moreError} moreRef={more} retryRef={retryMore} onMore={showMore} />
    </div>
  );
}
