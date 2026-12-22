import { useEffect, useMemo, useRef, useState } from 'react';
import { DataTable, Badge, Banner, Button, EmptyState, Facts, FilterBar, Status, TextLink } from '@nalet/design-system';
import type { DataTableColumn } from '@nalet/design-system';
import { TITLES_POPIN } from './tables';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { filtered, titlesFilterOf, titlesParamsOf, type ListHandOver, type TitlesFilter } from '../lib/apps';
import { useArtwork, useSeen } from '../lib/artwork';
import { useQuery } from '../lib/useQuery';
import { useCatalogStream, debounced } from '../lib/stream';
import { HAS_ORIGINAL_OPTIONS, LIST_Q, LIST_Q_UNSIZED, listVariables, withoutSizes, yearOptions } from './catalog';
import { sizeText } from './compliance';
import { noticeFrom, type DeletionNotice } from './deletion';
import { titleDeleted } from './outcome';
import { statusState } from './status';
import { tabCount } from './tabs';
import { adminViewHref, episodeStateText } from './processing';
import { BASE_NOSLASH } from '../lib/basepath';
import { CouldntLoad, Loading, ReadFailed } from './States';

interface Item {
  id: string;
  type: string;
  title: string;
  year: number | null;
  posterUrl: string | null;
  isPackaged: boolean;
  overallStatus: { overallStatus: string | null } | null;
  // what it has on disk, from a katalog-manager that says it (LIST_Q);
  // hasOriginal null of a series, a season or an album
  hasOriginal?: boolean | null;
  originalBytes?: number | null;
  packageBytes?: number | null;
}

const GENRES_Q = `{ genres { name } }`;

const TYPE_OPTIONS = [
  { label: 'all', value: '' },
  { label: 'movie', value: 'movie' },
  { label: 'series', value: 'series' },
  { label: 'episode', value: 'episode' },
  { label: 'album', value: 'album' },
];

// What each item has on disk, after its year: whether it has an original,
// badged as the packaged column badges its state, a word either way, '—'
// only where katalog-manager says nothing (a series, a season, an album),
// and the sizes of its originals and of its package as the rules tab writes
// sizes, numbers to the right in figures of one width, '—' for none.
const sizeColumns: DataTableColumn<Item>[] = [
  {
    id: 'hasOriginal',
    header: 'has original',
    wrapHeader: true,
    importance: 'low',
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
    header: 'original',
    align: 'right',
    importance: 'low',
    cell: (r) => <span className="kat__num">{sizeText(r.originalBytes)}</span>,
  },
  {
    id: 'packageBytes',
    header: 'package',
    align: 'right',
    importance: 'low',
    cell: (r) => <span className="kat__num">{sizeText(r.packageBytes)}</span>,
  },
];

export function CatalogList() {
  const nav = useNavigate();
  // What the item page just deleted, if it did (see ItemDetail's delete).
  const loc = useLocation();
  const deleted = noticeFrom(loc.state);
  // the filters are in the address, so a filtered list can be linked to and
  // comes back with the back button; a change replaces the address, it adds
  // no step to the history
  const [params, setParams] = useSearchParams();
  const filter = titlesFilterOf(params);
  const { search, type, genre, year, hasOriginal } = filter;
  const set = (key: keyof TitlesFilter) => (value: string) =>
    setParams(titlesParamsOf({ ...filter, [key]: value }), { replace: true, state: loc.state });
  const setSearch = set('search');
  const setType = set('type');
  const setGenre = set('genre');
  const setYear = set('year');
  const setHasOriginal = set('hasOriginal');
  // every filter and the search off, as the filter bar's clear all and the
  // empty state's clear filters do
  const clearFilters = () => setParams(new URLSearchParams(), { replace: true, state: loc.state });
  // A katalog-manager older than the sizes refuses a list that asks for
  // them: from then on the list is read without them, and shows neither
  // their columns nor their filter.
  const [unsized, setUnsized] = useState(false);
  const sized = !unsized;

  const vars = listVariables({ search, type, genre, year, hasOriginal }, sized);
  const { data, loading, error, refetch } = useQuery<{ items: Item[] }>(sized ? LIST_Q : LIST_Q_UNSIZED, vars, [
    search,
    type,
    genre,
    year,
    hasOriginal,
  ]);
  // the refusal is no error to show: the list reads again without them
  const refused = withoutSizes(error);
  useEffect(() => {
    if (refused) setUnsized(true);
  }, [refused]);
  // Live refresh: new/updated items appear without a manual reload (debounced —
  // one refetch per pipeline burst).
  const refresh = useMemo(() => debounced(refetch, 1200), [refetch]);
  useCatalogStream(refresh);
  // a title deleted from its page while the admin was already here
  useEffect(() => titleDeleted.subscribe(refetch), [refetch]);
  const genresData = useQuery<{ genres: { name: string }[] }>(GENRES_Q);

  // the sizes and the year drop under the title as the table narrows (TITLES_POPIN)
  const columns: DataTableColumn<Item>[] = [
    {
      id: 'title',
      header: 'title',
      importance: 'high',
      // the poster and the title in one cell, so what drops under the row
      // drops under the title; the title a real link: reachable by keyboard,
      // and it opens in a new tab
      cell: (r) => (
        <span className="kat__titlewithposter">
          <Thumb url={r.posterUrl} />
          <Link className="kat__break" to={`/item/${r.id}`} state={{ list: loc.search } satisfies ListHandOver}>
            {r.title}
          </Link>
        </span>
      ),
    },
    { id: 'type', header: 'type', importance: 'medium', cell: (r) => <span className="kat__mono">{r.type}</span> },
    { id: 'year', header: 'year', align: 'right', importance: 'medium', cell: (r) => r.year ?? '—' },
    ...(sized ? sizeColumns : []),
    {
      id: 'isPackaged',
      header: 'packaged',
      importance: 'medium',
      cell: (r) =>
        r.isPackaged ? (
          <Badge tone="green" dot>
            ready
          </Badge>
        ) : (
          <Badge tone="neutral">—</Badge>
        ),
    },
    {
      id: 'status',
      header: 'status',
      importance: 'high',
      cell: (r) => {
        const s = r.overallStatus?.overallStatus ?? 'unknown';
        return <Status state={statusState(s)} text={episodeStateText(s)} />;
      },
    },
  ];

  return (
    <div>
      {deleted && (
        <Deleted
          notice={deleted}
          onDismiss={() => nav({ pathname: loc.pathname, search: loc.search }, { replace: true, state: null })}
        />
      )}
      {/* the design system's filter bar: the search, the facets, clear all
          and the count; on a narrow screen the facets fold behind "filters".
          The year is a select: the bar counts and clears its facets only */}
      <FilterBar
        className="kat__listbar"
        search={{ value: search, onChange: setSearch, placeholder: 'search titles', label: 'search' }}
        filters={[
          { type: 'select', id: 'type', label: 'type', value: type, onChange: setType, options: TYPE_OPTIONS },
          {
            type: 'select',
            id: 'genre',
            label: 'genre',
            value: genre,
            onChange: setGenre,
            options: [{ label: 'all', value: '' }, ...(genresData.data?.genres ?? []).map((g) => ({ label: g.name, value: g.name }))],
          },
          { type: 'select', id: 'year', label: 'year', value: year, onChange: setYear, options: yearOptions(year) },
          ...(sized
            ? [{ type: 'select' as const, id: 'original', label: 'has original', value: hasOriginal, onChange: setHasOriginal, options: HAS_ORIGINAL_OPTIONS }]
            : []),
        ]}
        onClearAll={clearFilters}
        resultCount={!loading && data ? <Facts items={tabCount('items', data.items.length)} aria-label="items" className="kat__nowrap kat__listcount" /> : undefined}
      />

      {error && !refused && data && <ReadFailed what="the titles" error={error} onRetry={refetch} />}
      {error && !refused && !data ? (
        <CouldntLoad what="the titles" error={error} onRetry={refetch} />
      ) : (loading || refused) && !data ? (
        <Loading what="Loading the titles" />
      ) : (
        <DataTable
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(r) => r.id}
          aria-label="titles"
          popinBelow={TITLES_POPIN}
          dense
          empty={
            filtered(filter) ? (
              <EmptyState
                illustration="search"
                size="sm"
                headingLevel={3}
                title="no matches"
                actions={
                  <Button size="sm" onClick={clearFilters}>
                    clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                illustration="empty"
                size="sm"
                headingLevel={3}
                title="no titles yet"
                actions={
                  <TextLink className="kat__more-link" href={adminViewHref(BASE_NOSLASH, 'scans')}>
                    open scans
                  </TextLink>
                }
              />
            )
          }
        />
      )}
    </div>
  );
}

// A row's poster, fetched with the bearer token (see useArtwork) once the row
// comes near the viewport: a list of 200 titles loads the posters it shows,
// not every one at once. Until then, and without a poster, an empty frame.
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
