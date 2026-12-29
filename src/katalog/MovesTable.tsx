// The table moves under the storages (section Moves between storages): a row
// for each move that runs, waits or stays, and for each title whose old folder
// is still there, a page at a time as every list is. It stands there once there
// is one move or a filter is set.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { ActionMenu, DataTable, EmptyState, Button, FilterBar, Heading, KeepCase, Status } from '@nalet/design-system';
import type { DataTableColumn, FilterDef } from '@nalet/design-system';
import { CircleStop } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { BASE_NOSLASH } from '../lib/basepath';
import { codeOf } from '../lib/errors';
import { useGql } from '../lib/gql';
import { hidden } from '../lib/visible';
import { ListFooter } from './ListParts';
import { listCount, shownOf } from './lists';
import {
  END_MOVE,
  MOVES_Q,
  NO_MOVES_FILTER,
  STATE_FILTERS,
  canEnd,
  moveStateOf,
  movesFilterOf,
  movesFiltered,
  movesParamsOf,
  movesVariables,
  stateWordOf,
  type MoveRow,
  type MovesData,
  type MovesFilter,
} from './moves';
import { limited, sendGates } from './outcome';
import { PAGE_ROWS, type ReadPage } from './paged';
import { catalogItemHref } from './processing';
import { CouldntLoad, ReadFailed } from './States';
import { READ_LIMIT_MS } from './steady';
import { bytesText, saidByServer } from './storages';
import { MOVES_POPIN } from './tables';
import type { useOutcome } from './useOutcome';
import { usePagedList } from './usePagedList';
import { LIST_WORDS, MOVE_WORDS as W, NOT_IN_CATALOG, actionsFor, couldnt } from './words';

const titleOf = (r: MoveRow) => r.title ?? NOT_IN_CATALOG;

export function MovesTable({
  storages,
  every,
  bring,
  outcome,
  onChanged,
  onGone,
}: {
  /** the storages' names, the first one first */
  storages: string[];
  /** how often the table is read again while the window is in sight */
  every: number;
  /** counts the links that asked for the table: it is brought into view */
  bring: number;
  /** the page's banner, where a move couldn't be ended */
  outcome: ReturnType<typeof useOutcome>;
  /** a move was ended: the storages' numbers changed */
  onChanged: () => void;
  /** the table went while it had the focus */
  onGone: () => void;
}) {
  const gql = useGql();
  // the latest fetcher: a silent renew of the token does not read the list again
  const gqlRef = useRef(gql);
  gqlRef.current = gql;
  const [params, setParams] = useSearchParams();
  const filter = movesFilterOf(params, storages);
  const filtering = movesFiltered(filter);
  const change = (f: MovesFilter) => setParams(movesParamsOf(f), { replace: true });
  const vars = movesVariables(filter);

  const reader: ReadPage<MoveRow> = async ({ first, after }) => {
    // "of" every move: not of the titles still to go, which are none
    const d = await limited(
      () => gqlRef.current<MovesData>(MOVES_Q, { ...vars, first, after, filtered: filtering && filter.state !== 'to-go' && !after }),
      READ_LIMIT_MS,
    );
    const { rows, total, nextCursor } = d.storageMoves;
    return { rows, total, nextCursor, all: after ? undefined : (d.all?.total ?? null) };
  };

  const { list, paged, current, key, more, retryMore, retryRead, table, showMore, readAgain } = usePagedList<MoveRow, typeof vars>({
    idOf: (r) => r.id,
    refused: (e) => codeOf(e) === 'BAD_CURSOR',
    vars,
    ready: true,
    reader,
    links: 'tbody tr[data-nc-item]',
  });

  // read again with the storages: what runs moves on without the catalog saying
  // so. A read under way is left to end.
  useEffect(() => {
    const t = setInterval(() => {
      if (!hidden() && !list.snapshot().reading) list.refresh();
    }, every);
    return () => clearInterval(t);
  }, [list, every]);

  const rows = paged.rows;
  const failed = paged.error;
  // once there is one move or a filter is set; while another question is read,
  // as it was
  const stood = useRef(false);
  if (filtering) stood.current = true;
  else if (current) stood.current = paged.read ? (paged.total ?? 0) > 0 || rows.length > 0 : !!failed;
  const shown = stood.current;

  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLDivElement>(null);
  // the last link that was answered
  const brought = useRef(bring);
  useEffect(() => {
    if (bring === brought.current || !shown) return;
    brought.current = bring;
    heading.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView?.({ block: 'start' });
  }, [bring, shown]);

  // a section that goes with the focus in it hands the focus on
  const held = useRef(false);
  useLayoutEffect(() => {
    if (shown) return;
    if (held.current && (!document.activeElement || document.activeElement === document.body)) onGone();
    held.current = false;
  });

  // ---- end move: sent at once

  // the row whose move was ended, by its place: where the row or its menu goes
  // with the focus, the row now there takes it
  const ended = useRef<number | null>(null);
  async function end(row: MoveRow) {
    const at = rows.findIndex((r) => r.id === row.id);
    await sendGates.through(`end move ${row.itemId}`, async () => {
      const done = await outcome.attempt(couldnt('end', 'the move'), async () => {
        try {
          await limited(() => gqlRef.current(END_MOVE, { itemId: row.itemId }));
        } catch (e) {
          if (!saidByServer(codeOf(e))) throw e;
          return { done: false, text: '', details: e instanceof Error ? e.message : String(e) };
        }
        return { done: true, text: W.ended };
      });
      if (done) ended.current = Math.max(0, at);
      // refused as much as done, the list shows what is so now
      list.refresh();
      onChanged();
    });
  }
  useEffect(() => {
    const at = ended.current;
    if (at === null || paged.reading) return;
    ended.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const all = table.current?.querySelectorAll<HTMLElement>('tbody tr[data-nc-item]');
    const row = all?.[Math.min(at, all.length - 1)];
    (row ?? heading.current)?.focus();
  }, [paged.rows, paged.reading, table]);

  const columns: DataTableColumn<MoveRow>[] = [
    {
      id: 'title',
      header: W.title,
      importance: 'high',
      cell: (r) =>
        r.title === null ? (
          <span className="kat__muted">{NOT_IN_CATALOG}</span>
        ) : (
          <a className="kat__break" href={catalogItemHref(BASE_NOSLASH, r.itemId)}>
            {r.title}
          </a>
        ),
    },
    { id: 'from', header: W.from, importance: 'low', cell: (r) => <KeepCase>{r.from ?? '—'}</KeepCase> },
    { id: 'to', header: W.to, importance: 'medium', cell: (r) => <KeepCase>{r.to ?? '—'}</KeepCase> },
    // under the title on a phone: beside it and the row's menu there is no room
    // for it with large text
    { id: 'state', header: W.state, importance: 'medium', cell: (r) => <Status {...moveStateOf(r.state)} /> },
    {
      id: 'waitsFor',
      header: W.waitsFor,
      importance: 'medium',
      cell: (r) =>
        r.waitsFor || r.file ? (
          <span className="kat__waits-cell">
            <span>{r.waitsFor ?? '—'}</span>
            {r.file && <span className="kat__mono kat__break kat__muted">{r.file}</span>}
          </span>
        ) : (
          '—'
        ),
    },
    { id: 'size', header: W.size, importance: 'low', align: 'right', cell: (r) => <span className="kat__num">{bytesText(r.sizeBytes)}</span> },
    { id: 'done', header: W.done, importance: 'low', align: 'right', cell: (r) => <span className="kat__num">{r.done ?? '—'}</span> },
    {
      id: 'action',
      header: '',
      align: 'right',
      importance: 'high',
      cell: (r) =>
        canEnd(r) ? (
          <ActionMenu
            size="sm"
            label={actionsFor(titleOf(r))}
            items={[{ id: 'end', label: W.endMove, icon: <CircleStop size={13} />, onSelect: () => void end(r) }]}
          />
        ) : null,
    },
  ];

  const filters: FilterDef[] = [
    {
      type: 'select',
      id: 'storage',
      label: W.storage,
      value: filter.storage,
      onChange: (storage: string) => change({ ...filter, storage }),
      options: [{ label: LIST_WORDS.all, value: '' }, ...storages.map((s) => ({ label: s, value: s }))],
    },
    {
      type: 'select',
      id: 'state',
      label: W.state,
      value: filter.state,
      onChange: (state: string) => change({ ...filter, state: state as MovesFilter['state'] }),
      options: [{ label: LIST_WORDS.all, value: '' }, ...STATE_FILTERS.map((s) => ({ label: stateWordOf(s), value: s }))],
    },
  ];

  // a count no smaller than the rows shown, where one went since
  const total = paged.total === null ? null : Math.max(paged.total, rows.length);
  const all = paged.all === null ? null : Math.max(paged.all, total ?? 0);
  const read = current && paged.read;
  const count = read ? listCount(total, all, filtering) : undefined;
  const footer = read && total !== null && rows.length > 0 ? shownOf(rows.length, total, !!paged.next, PAGE_ROWS) : null;
  const nothing = read && rows.length === 0 && paged.reading === null;

  if (!shown) return null;
  return (
    <section
      ref={section}
      className="kat__moves"
      aria-label={W.heading}
      onFocus={() => (held.current = true)}
      onBlur={(e) => {
        // a focus that goes elsewhere leaves; one that falls (no other element
        // takes it) stays counted
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) held.current = false;
      }}
    >
      <div ref={heading} tabIndex={-1} className="kat__moves-head">
        <Heading level={2}>{W.heading}</Heading>
      </div>
      <FilterBar filters={filters} onClearAll={() => change(NO_MOVES_FILTER)} resultCount={count} />
      {failed && paged.read && <ReadFailed what="the moves" error={failed} retryRef={retryRead} onRetry={() => readAgain(() => list.refresh())} />}
      {failed && !paged.read ? (
        <CouldntLoad what="the moves" error={failed} size="sm" retryRef={retryRead} onRetry={() => readAgain(() => list.show(key, reader))} />
      ) : (
        <div ref={(el) => void (table.current = el)} className="kat__listbox">
          <DataTable
            columns={columns}
            rows={[...rows]}
            rowKey={(r) => r.id}
            aria-label={W.heading}
            popinBelow={MOVES_POPIN}
            dense
            // only while the rows are not of what is asked: a row read again
            // keeps its place
            loading={!current}
            empty={
              nothing ? (
                <EmptyState
                  illustration="search"
                  size="sm"
                  headingLevel={3}
                  title={LIST_WORDS.noMatches}
                  actions={
                    <Button size="sm" onClick={() => change(NO_MOVES_FILTER)}>
                      {LIST_WORDS.clearFilters}
                    </Button>
                  }
                />
              ) : undefined
            }
          />
        </div>
      )}
      <ListFooter footer={footer} what="the moves" loading={paged.moreAsked} error={paged.moreError} moreRef={more} retryRef={retryMore} onMore={showMore} />
    </section>
  );
}
