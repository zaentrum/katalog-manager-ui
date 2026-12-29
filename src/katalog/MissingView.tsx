// The view missing (section Missing episodes): every missing episode of the
// library in one list, 50 rows at a time, as every list is (section Lists).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, DataTable, DateCell, EmptyState, FilterBar, Heading, KeepCase, Toolbar } from '@nalet/design-system';
import type { DataTableColumn, DataTableSort, FilterDef } from '@nalet/design-system';
import { Download } from 'lucide-react';
import { Link, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { useQuery } from '../lib/useQuery';
import { KATALOG_BASE, useGql } from '../lib/gql';
import { codeOf } from '../lib/errors';
import { useDownload } from '../lib/download';
import { useNarrow } from '../lib/useNarrow';
import { MISSING_POPIN } from './tables';
import { LIBRARIES_Q, noLibraries, wordsClass } from './titles';
import {
  GAP_SORTS,
  MISSING_Q,
  firstGapDir,
  missingCsvUrl,
  missingHref,
  missingOf,
  missingParamsOf,
  missingRowId,
  missingVariables,
  unknownHref,
  type GapSortKey,
  type MissingQuery,
  type MissingRow,
} from './missing';
import type { ReadPage } from './paged';
import { listNumbers } from './lists';
import { usePagedList } from './usePagedList';
import { useListPlace } from './useListPlace';
import { comesBack, placeOf } from './listPlace';
import { ListFooter, SortSelect } from './ListParts';
import { CouldNot, Stale, useAfter } from './ViewStates';
import { useOutcome } from './useOutcome';
import { episodeLabel } from './people';
import { fmtCount } from './numbers';
import { MISSING_WORDS as words, couldnt } from './words';

const SORT_WORDS: Record<GapSortKey, string> = { aired: words.aired, series: words.series };

// the libraries and the number of series unknown as last read, so that a list
// come back to shows them at once
const known: { libraries: { id: string; name: string }[] | null; unknown: Map<string, number> } = { libraries: null, unknown: new Map() };

export function MissingView() {
  const gql = useGql();
  // the latest fetcher: a silent renew of the token does not read the list again
  const gqlRef = useRef(gql);
  gqlRef.current = gql;
  const loc = useLocation();
  const navigation = useNavigationType();
  const [back] = useState(() => (comesBack(navigation, loc.state) ? placeOf<MissingRow>('missing') : null));

  // the search, the filter and the sort are in the address; a change replaces it
  const [params, setParams] = useSearchParams();
  const asked = missingOf(params);

  const librariesData = useQuery<{ libraries: { id: string; name: string }[] }>(LIBRARIES_Q);
  if (librariesData.data) known.libraries = librariesData.data.libraries;
  else if (noLibraries(librariesData.error)) known.libraries = [];
  const { libraries } = known;
  // a library the catalog doesn't have is none
  const query: MissingQuery = libraries && !libraries.some((l) => l.id === asked.library) ? { ...asked, library: '' } : asked;
  // a library in the address is asked only once the libraries say whether it
  // is one
  const needsLibraries = !!asked.library && libraries === null;

  const change = (q: MissingQuery) => setParams(missingParamsOf(q), { replace: true, state: loc.state });
  const clearFilters = () => change({ ...query, search: '', library: '' });
  const sortBy = (next: DataTableSort) => {
    const sort = GAP_SORTS.find((s) => s === next.columnId);
    if (sort) change({ ...query, sort, dir: next.direction === 'ascending' ? 'asc' : 'desc' });
  };

  // ---- the rows

  const vars = missingVariables(query);
  const filtering = !!(vars.search || vars.library);

  const reader: ReadPage<MissingRow> = async ({ first, after }) => {
    const d = await gqlRef.current<{
      episodeGaps: { total: number; unknownSeries: number; nextCursor: string | null; rows: MissingRow[] };
      all?: { total: number };
    }>(MISSING_Q, { ...vars, first, after, filtered: filtering && !after });
    // shown with the rows: the list draws again as it takes them
    known.unknown.set(vars.library ?? '', d.episodeGaps.unknownSeries);
    return { rows: d.episodeGaps.rows, total: d.episodeGaps.total, nextCursor: d.episodeGaps.nextCursor, all: after ? undefined : (d.all?.total ?? null) };
  };

  const { list, paged, current, key, more, retryMore, retryRead, table, showMore, readAgain } = usePagedList<MissingRow, typeof vars>({
    idOf: missingRowId,
    // a cursor refused: from the top
    refused: (e) => codeOf(e) === 'BAD_CURSOR',
    reread: librariesData.refetch,
    vars,
    ready: !needsLibraries,
    reader,
    // the search once the typing stops
    wait: (before) => (before.search !== vars.search && JSON.stringify({ ...before, search: null }) === JSON.stringify({ ...vars, search: null }) ? 300 : 0),
    links: 'tbody a',
    kept: back,
  });

  const root = useRef<HTMLDivElement>(null);
  const open = useListPlace<MissingRow>('missing', list, root, back, false);

  // when the rows on the screen were last read
  const loadedAt = useRef(Date.now());
  useEffect(() => {
    if (paged.read && !paged.reading && !paged.error) loadedAt.current = Date.now();
  }, [paged.read, paged.reading, paged.error, paged.rows]);

  // a box in which the column aired, which sorts, is folded
  const [sortBox, folded] = useNarrow((MISSING_POPIN.medium + 0.5) / 16);
  const tableRef = useCallback(
    (el: HTMLDivElement | null) => {
      table.current = el;
      sortBox(el);
    },
    [table, sortBox],
  );

  // ---- download CSV

  const download = useDownload();
  const outcome = useOutcome();
  const [saving, setSaving] = useState(false);
  async function saveCsv() {
    setSaving(true);
    try {
      await outcome.attempt(couldnt('download', 'the CSV'), async () => {
        await download(missingCsvUrl(KATALOG_BASE, vars), 'missing-episodes.csv');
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
  const unknown = known.unknown.get(query.library) ?? null;

  const columns: DataTableColumn<MissingRow>[] = [
    {
      id: 'series',
      header: words.series,
      importance: 'high',
      firstSortDirection: 'ascending',
      cell: (r) => (
        <Link className={wordsClass(r.series.title)} to={missingHref(r)} data-title={missingRowId(r)} onClick={() => open(missingRowId(r))}>
          {r.series.title}
        </Link>
      ),
    },
    { id: 'episode', header: words.episode, importance: 'high', sortable: false, cell: (r) => <span className="kat__num">{episodeLabel(r.seasonNumber, r.episodeNumber)}</span> },
    { id: 'title', header: words.title, importance: 'medium', sortable: false, cell: (r) => <span className="kat__break">{r.title || '—'}</span> },
    { id: 'aired', header: words.aired, importance: 'medium', firstSortDirection: 'descending', cell: (r) => <DateCell value={r.airDate} /> },
  ];

  const filters: FilterDef[] = libraries?.length
    ? [
        {
          type: 'select',
          id: 'library',
          label: words.library,
          value: query.library,
          onChange: (library: string) => change({ ...query, library }),
          options: [{ label: words.all, value: '' }, ...libraries.map((l) => ({ label: l.name, value: l.id }))],
        },
      ]
    : [];

  const unread = needsLibraries && librariesData.error ? librariesData.error : null;
  const loading = !unread && !failed && (paged.of === null || (!paged.read && rows.length === 0));
  const loadingShown = useAfter(loading);
  const nothing = !loading && current && paged.read && rows.length === 0 && paged.reading === null;

  const empty = filtering ? (
    <EmptyState
      illustration="search"
      size="sm"
      headingLevel={3}
      title={words.noMatches}
      actions={
        <Button size="sm" onClick={clearFilters}>
          {words.clearFilters}
        </Button>
      }
    />
  ) : (
    <EmptyState illustration="empty" size="sm" headingLevel={3} title={words.none} />
  );

  const listTable = (of: readonly MissingRow[], busy: boolean) => (
    <DataTable
      columns={columns}
      rows={[...of]}
      rowKey={missingRowId}
      aria-label={words.missing}
      popinBelow={MISSING_POPIN}
      // series and episode never fold: on a narrow phone their cells take
      // half the padding
      className="kat__fit"
      dense
      manualSort
      sort={{ columnId: query.sort, direction: query.dir === 'asc' ? 'ascending' : 'descending' }}
      onSortChange={sortBy}
      loading={busy}
      empty={nothing ? empty : undefined}
    />
  );

  return (
    <div className="kat__view" ref={root}>
      <Heading level={2}>{words.missing}</Heading>
      <FilterBar
        search={{ value: asked.search, onChange: (search: string) => change({ ...query, search }), placeholder: words.search, label: words.searchName }}
        filters={filters}
        onClearAll={clearFilters}
        resultCount={count}
      />
      {/* the series of the library whose number is unknown: they have no row
          here, and the view series lists them */}
      {unknown !== null && (
        <p className="kat__unknown">
          <span className="kat__muted">{words.seriesUnknown}</span>{' '}
          {unknown > 0 ? (
            <Link to={unknownHref(query.library)} aria-label={`${words.seriesUnknown} ${fmtCount(unknown)}`}>
              {fmtCount(unknown)}
            </Link>
          ) : (
            <span>{fmtCount(unknown)}</span>
          )}
        </p>
      )}
      <div className="kat__tools">
        {folded && (
          <SortSelect
            value={query.sort}
            options={GAP_SORTS.map((value) => ({ value, label: SORT_WORDS[value] }))}
            onPick={(sort) => change({ ...query, sort, dir: firstGapDir(sort) })}
          />
        )}
        <Toolbar label={words.missing}>
          <Button
            variant="ghost"
            size="sm"
            className="kat__download"
            leading={<Download size={14} />}
            loading={saving}
            disabled={needsLibraries || (!!failed && !paged.read) || (current && paged.total === 0)}
            onClick={() => void saveCsv()}
          >
            {words.download} <KeepCase>CSV</KeepCase>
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
            {listTable([], true)}
          </div>
        )
      ) : (
        <div ref={tableRef} className="kat__listbox">
          {listTable(rows, !current || paged.reading !== null)}
        </div>
      )}

      <ListFooter footer={footer} what={words.what} loading={paged.moreAsked} error={paged.moreError} moreRef={more} retryRef={retryMore} onMore={showMore} />
    </div>
  );
}
