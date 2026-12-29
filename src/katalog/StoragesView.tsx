import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionMenu, DataTable, DateCell, Heading, KeepCase, Status, Toolbar } from '@nalet/design-system';
import type { DataTableColumn } from '@nalet/design-system';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { codeOf } from '../lib/errors';
import { MovesTable } from './MovesTable';
import { movesParamsOf, noMoves } from './moves';
import { useGql } from '../lib/gql';
import { debounced, useCatalogStream } from '../lib/stream';
import { hidden, useBackToFront } from '../lib/visible';
import { useStorages } from './KatalogLayout';
import { AddStorageDialog, EditStorageDialog, RemoveStorageDialog } from './StorageDialogs';
import {
  ADD_STORAGE,
  PASSING_Q,
  REMOVE_STORAGE,
  STORAGES_Q,
  UPDATE_STORAGE,
  UPDATE_STORAGE_PASSING,
  VOLUMES_Q,
  bytesText,
  editable,
  finishedText,
  freeVolumes,
  heldText,
  leaveFreeText,
  newTitlesText,
  passingText,
  removable,
  saidByServer,
  stateOf,
  targetsOf,
  whenFullText,
  type PassingData,
  type Storage,
  type StorageChange,
  type StoragesData,
  type VolumesData,
} from './storages';
import { CouldntLoad, Loading, Nothing, ReadFailed } from './States';
import { STORAGES_PASSING_POPIN, STORAGES_POPIN } from './tables';
import { useDialog, useOutcome } from './useOutcome';
import { useSteadyRead } from './useSteadyRead';
import { MOVE_WORDS as M, STORAGE_WORDS as W, TOASTS, actionsFor, couldnt } from './words';

/** How often the open view is read again: what is free and whether a storage
 *  is there change without the catalog saying so. */
export const STORAGES_REREAD_MS = 30_000;

// StoragesRoute is the view at its address: only where the console has the
// page. Elsewhere the address answers as an unknown one does.
export function StoragesRoute() {
  const { page, error, again } = useStorages();
  if (page === 'off') return <Navigate to="/" replace />;
  if (page === 'asking') return <Loading what="Loading the storages" />;
  if (page === 'failed') {
    return (
      <div className="kat__view">
        <Heading level={2}>{W.heading}</Heading>
        <CouldntLoad what="the storages" error={error} onRetry={again} />
      </div>
    );
  }
  return <StoragesView />;
}

// StoragesView is the table of the storages titles are kept on, a row each,
// with edit, remove and add storage.
export function StoragesView() {
  const gql = useGql();
  // two reads: the table does not wait for the volumes, which only add storage
  // needs
  const list = useSteadyRead<StoragesData>(STORAGES_Q);
  const volumes = useSteadyRead<VolumesData>(VOLUMES_Q);
  // where finished titles go, asked apart too: a katalog-manager without moves
  // refuses it, and is not asked again while this view is open
  const [older, setOlder] = useState(false);
  const passing = useSteadyRead<PassingData>(older ? null : PASSING_Q);
  const refusedPassing = noMoves(passing.error);
  useEffect(() => {
    if (refusedPassing) setOlder(true);
  }, [refusedPassing]);
  const passingError = refusedPassing || older ? null : passing.error;
  const { data, error } = list;
  const { refetch: rereadList, tick: tickList, retry: retryList } = list;
  const { refetch: rereadVolumes, tick: tickVolumes, retry: retryVolumes } = volumes;
  const { refetch: rereadPassing, tick: tickPassing, retry: retryPassing } = passing;
  const refetch = useCallback(() => {
    rereadList();
    rereadVolumes();
    rereadPassing();
  }, [rereadList, rereadVolumes, rereadPassing]);
  const retry = () => {
    retryList();
    retryVolumes();
    retryPassing();
  };
  const refresh = useMemo(() => debounced(refetch, 1200), [refetch]);
  useCatalogStream(refresh);
  useBackToFront(refetch);
  useEffect(() => {
    const t = setInterval(() => {
      if (hidden()) return;
      tickList();
      tickVolumes();
      tickPassing();
    }, STORAGES_REREAD_MS);
    return () => clearInterval(t);
  }, [tickList, tickVolumes, tickPassing]);

  // the page's own banner: where a dialog's send fails after the dialog was left
  const page = useOutcome();
  const [editing, setEditing] = useState<Storage | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Storage | null>(null);
  const editDialog = useDialog(!!editing, page.sink, `edit storage ${editing?.name ?? ''}`, () => {
    setEditing(null);
    refetch();
  });
  const addDialog = useDialog(adding, page.sink, 'add storage', () => {
    setAdding(false);
    refetch();
  });
  const removeDialog = useDialog(!!removing, page.sink, `remove storage ${removing?.name ?? ''}`, () => {
    setRemoving(null);
    refetch();
  });

  // the finished titles are shown with several storages, once they are said
  const passed = older ? null : (passing.data?.storages ?? null);
  const moving = !!passed && (data?.storages.length ?? 0) > 1 && passed.some((p) => p.finishedTo !== null);
  const storages: Storage[] = (data?.storages ?? []).map((s) => {
    const p = moving ? passed!.find((x) => x.name === s.name) : undefined;
    return p ? { ...s, finishedTo: p.finishedTo, toGo: p.toGo, notMoved: p.notMoved } : s;
  });
  const free = data && volumes.data ? freeVolumes(volumes.data.folderChoices, storages) : [];
  // the links to go and not moved ask for the table moves
  const [bring, setBring] = useState(0);
  const passingCell = (s: Storage, n: number | null | undefined, state: 'to-go' | 'stays') => {
    const text = passingText(s.finishedTo, n);
    const warn = state === 'stays' && !!n;
    return (
      <span className={warn ? 'kat__num kat__warn' : 'kat__num'}>
        {n && text !== '—' ? (
          <Link
            to={{ search: `?${movesParamsOf({ storage: s.name, state })}` }}
            replace
            aria-label={`${s.name} ${state === 'stays' ? M.notMoved : M.toGo} ${text}`}
            onClick={() => setBring((v) => v + 1)}
          >
            {text}
          </Link>
        ) : (
          text
        )}
      </span>
    );
  };

  // Once the last free volume became a storage, add storage is gone, and the
  // focus it was given back would fall to the page: the new row's menu takes it.
  const view = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const added = useRef<string | null>(null);
  useEffect(() => {
    const name = added.current;
    if (!name || adding || !storages.some((s) => s.name === name)) return;
    added.current = null;
    const at = document.activeElement;
    if (free.length > 0 || (at && at !== document.body && at.isConnected)) return;
    Array.from(view.current?.querySelectorAll('button') ?? [])
      .find((b) => b.getAttribute('aria-label') === actionsFor(name))
      ?.focus();
  });

  // One change, sent from its dialog. The catalog's refusal stands in the
  // dialog, and the list is read again as what it was refused for may show.
  async function send(
    dialog: ReturnType<typeof useDialog>,
    asked: string,
    done: string,
    query: string,
    vars: Record<string, unknown>,
    close: () => void,
    after?: () => void,
  ) {
    await dialog.send(
      asked,
      async () => {
        try {
          await gql(query, vars);
        } catch (e) {
          refetch();
          if (!saidByServer(codeOf(e))) throw e;
          return { done: false, text: '', details: e instanceof Error ? e.message : String(e) };
        }
        after?.();
        refetch();
        return { done: true, text: done };
      },
      close,
    );
  }

  function save(change: StorageChange | null) {
    const close = () => setEditing(null);
    if (!change) {
      void editDialog.send(couldnt('save', 'the storage'), async () => ({ done: true, text: TOASTS.noChanges }), close);
      return;
    }
    const query = change.finishedTo === undefined ? UPDATE_STORAGE : UPDATE_STORAGE_PASSING;
    void send(editDialog, couldnt('save', 'the storage'), W.saved, query, { ...change }, close);
  }

  const columns: DataTableColumn<Storage>[] = [
    { id: 'name', header: W.name, importance: 'high', cell: (s) => <span className="kat__nowrap"><KeepCase>{s.name}</KeepCase></span> },
    {
      id: 'state',
      header: W.state,
      importance: 'medium',
      cell: (s) => {
        const state = stateOf(s);
        if (!state) return '—';
        return (
          <span className="kat__state-cell">
            <Status {...state} />
            {/* since when it is away, in the line under it */}
            {s.state === 'AWAY' && <DateCell value={s.since} />}
          </span>
        );
      },
    },
    { id: 'newTitles', header: W.newTitles, importance: 'low', cell: newTitlesText },
    { id: 'size', header: W.size, importance: 'low', align: 'right', cell: (s) => <span className="kat__num">{bytesText(s.sizeBytes)}</span> },
    { id: 'free', header: W.free, importance: 'medium', align: 'right', cell: (s) => <span className="kat__num">{bytesText(s.freeBytes)}</span> },
    { id: 'promised', header: W.promised, importance: 'low', align: 'right', cell: (s) => <span className="kat__num">{bytesText(s.promisedBytes)}</span> },
    { id: 'leaveFree', header: W.leavesFree, importance: 'low', align: 'right', cell: (s) => <span className="kat__num">{leaveFreeText(s)}</span> },
    { id: 'whenFull', header: W.whenFull, importance: 'low', cell: (s) => <KeepCase>{whenFullText(s)}</KeepCase> },
    ...(moving
      ? ([
          { id: 'finishedTo', header: M.finishedTitles, importance: 'low', wrapHeader: true, cell: (s) => <KeepCase>{finishedText(s)}</KeepCase> },
          { id: 'toGo', header: M.toGo, importance: 'low', align: 'right', cell: (s) => passingCell(s, s.toGo, 'to-go') },
          { id: 'notMoved', header: M.notMoved, importance: 'low', align: 'right', wrapHeader: true, cell: (s) => passingCell(s, s.notMoved, 'stays') },
        ] satisfies DataTableColumn<Storage>[])
      : []),
    { id: 'titles', header: W.titles, importance: 'low', align: 'right', cell: (s) => <span className="kat__num">{heldText(s)}</span> },
    {
      id: 'action',
      header: '',
      align: 'right',
      importance: 'high',
      cell: (s) =>
        editable(s) ? (
          <ActionMenu
            size="sm"
            label={actionsFor(s.name)}
            items={[
              {
                id: 'edit',
                label: W.edit,
                icon: <Pencil size={13} />,
                onSelect: () => {
                  page.clear();
                  editDialog.clear();
                  setEditing(s);
                },
              },
              ...(removable(s)
                ? [
                    {
                      id: 'remove',
                      label: W.remove,
                      icon: <Trash2 size={13} />,
                      danger: true,
                      onSelect: () => {
                        page.clear();
                        removeDialog.clear();
                        setRemoving(s);
                      },
                    },
                  ]
                : []),
            ]}
          />
        ) : null,
    },
  ];

  return (
    <div ref={view} className="kat__view kat__storages">
      <div ref={top} tabIndex={-1}>
        <Heading level={2}>{W.heading}</Heading>
      </div>
      {/* only while the volumes are known and one is left to be made a storage */}
      {free.length > 0 && !volumes.error && (
        <Toolbar
          label={W.heading}
          actions={[
            {
              id: 'add',
              label: W.addStorage,
              icon: <Plus size={15} />,
              emphasized: true,
              onSelect: () => {
                page.clear();
                addDialog.clear();
                setAdding(true);
              },
            },
          ]}
        />
      )}
      {page.banner}
      {data && (error ?? volumes.error ?? passingError) && <ReadFailed what="the storages" error={(error ?? volumes.error ?? passingError)!} onRetry={retry} />}
      {error && !data ? (
        <CouldntLoad what="the storages" error={error} onRetry={retry} />
      ) : !data ? (
        <Loading what="Loading the storages" />
      ) : (
        <DataTable
          columns={columns}
          rows={storages}
          rowKey={(s) => s.name}
          aria-label={W.heading}
          popinBelow={moving ? STORAGES_PASSING_POPIN : STORAGES_POPIN}
          dense
          empty={<Nothing title={W.none} />}
        />
      )}
      {moving && (
        <MovesTable
          storages={storages.map((s) => s.name)}
          every={STORAGES_REREAD_MS}
          bring={bring}
          outcome={page}
          onChanged={refetch}
          onGone={() => top.current?.focus()}
        />
      )}

      {editing && (
        <EditStorageDialog
          storage={editing}
          others={storages.filter((s) => s.name !== editing.name).map((s) => s.name)}
          targets={targetsOf(editing.name, passed ?? [])}
          busy={editDialog.busy}
          banner={editDialog.banner}
          onClose={() => setEditing(null)}
          onSave={save}
        />
      )}
      {adding && (
        <AddStorageDialog
          volumes={free}
          busy={addDialog.busy}
          banner={addDialog.banner}
          onClose={() => setAdding(false)}
          onAdd={(volume) =>
            void send(addDialog, couldnt('add', 'the storage'), W.added, ADD_STORAGE, { volume }, () => setAdding(false), () => {
              added.current = volume;
            })
          }
        />
      )}
      {removing && (
        <RemoveStorageDialog
          storage={removing}
          busy={removeDialog.busy}
          banner={removeDialog.banner}
          onClose={() => setRemoving(null)}
          onRemove={() => void send(removeDialog, couldnt('remove', 'the storage'), W.removed, REMOVE_STORAGE, { name: removing.name }, () => setRemoving(null))}
        />
      )}
    </div>
  );
}
