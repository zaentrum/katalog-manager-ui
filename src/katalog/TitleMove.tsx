// A title's move to another storage (section Moves between storages): what its
// head says while it moves, the button move beside storage on the tab details,
// and the dialog that orders it.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Facts, Field, KeepCase, Modal, Select } from '@nalet/design-system';
import { codeOf } from '../lib/errors';
import { useGql } from '../lib/gql';
import { debounced, type CatalogNote } from '../lib/stream';
import { AskFailed } from './AskFailed';
import { MOVE_PLAN_Q, MOVE_STORAGES_Q, MOVE_TITLE, MOVING_Q, movable, movingOf, noMoves, type MovingData } from './moves';
import { fmtCount } from './numbers';
import { bytesText, saidByServer } from './storages';
import { useAsked } from './useAsked';
import { useDialog, type useOutcome } from './useOutcome';
import { useRereadWhileWaiting } from './useRereadWhileWaiting';
import { useSteadyRead } from './useSteadyRead';
import { MOVE_WORDS as W, couldnt } from './words';

export interface TitleMove {
  /** an event of the catalog's stream: whether the title moves is asked again */
  note: (n: CatalogNote) => void;
  /** what the head says while the title moves */
  head: ReactNode;
  /** the storage's value on the tab details, with the button move */
  storage: (name: string) => ReactNode;
  /** counts up where the title lies elsewhere now: a move came to an end, or
   *  one ordered found it there already */
  over: number;
  dialog: ReactNode;
}

export function useTitleMove(itemId: string, type: string | null | undefined, page: ReturnType<typeof useOutcome>, onOver: () => void): TitleMove {
  const gql = useGql();
  // a katalog-manager without moves refuses the question: it is not asked again
  // while this page is open, and the page has nothing of them
  const [older, setOlder] = useState(false);
  const ask = movable(type) && !older;
  const moving = useSteadyRead<MovingData>(ask ? MOVING_Q : null, { id: itemId });
  const refused = noMoves(moving.error);
  useEffect(() => {
    if (refused) setOlder(true);
  }, [refused]);
  const { refetch, tick } = moving;
  const on = ask ? movingOf(moving.data) : null;
  // asked of a catalog that has moves: the button has something to go by
  const known = ask && !!moving.data;

  const refresh = useMemo(() => debounced(refetch, 800), [refetch]);
  // a series' notes are of its episodes too
  const note = (n: CatalogNote) => {
    if (ask && (type === 'series' || !n.itemId || n.itemId === itemId || n.type === 'reconnected')) refresh();
  };
  // what moves is read again: a move that ends may say nothing on the stream.
  // So is a question not answered yet: the button comes with its answer
  useRereadWhileWaiting(!!on || (ask && !moving.data), tick);

  // where the title lies is read anew, and the title
  const [over, setOver] = useState(0);
  const latest = useRef(onOver);
  latest.current = onOver;
  const readAnew = useCallback(() => {
    setOver((n) => n + 1);
    latest.current();
  }, []);
  // a move that is over changed where the title lies
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !on && moving.data) readAnew();
    was.current = !!on;
  }, [on, moving.data, readAnew]);

  // ---- the dialog

  const [from, setFrom] = useState<string | null>(null);
  const open = from !== null;
  const close = () => setFrom(null);
  const dialog = useDialog(open, page.sink, `move ${itemId}`, () => {
    close();
    refetch();
  });
  // the move just ordered: its storage in the head takes the focus, which the
  // button that is closed now can't hold
  const ordered = useRef(false);
  const head = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ordered.current || !on) return;
    ordered.current = false;
    const at = document.activeElement;
    if (!at || at === document.body || (at as HTMLButtonElement).disabled) head.current?.focus();
  }, [on]);

  const move = useCallback(
    (storage: string) =>
      void dialog.send(
        couldnt('move', 'the title'),
        async () => {
          let added: number;
          try {
            added = (await gql<{ moveTitle: unknown[] }>(MOVE_TITLE, { itemId, storage })).moveTitle.length;
          } catch (e) {
            if (!saidByServer(codeOf(e))) throw e;
            return { done: false, text: '', details: e instanceof Error ? e.message : String(e) };
          }
          refetch();
          // no move added: the title lies there already, and the page was behind
          if (added === 0) {
            readAnew();
            return { done: true, text: '' };
          }
          ordered.current = true;
          return { done: true, text: W.added };
        },
        () => setFrom(null),
      ),
    [dialog, gql, itemId, refetch, readAnew],
  );

  return {
    note,
    head: on ? (
      <div ref={head} tabIndex={-1}>
        <Facts items={[{ name: W.movesTo, value: <KeepCase>{on.to ?? '—'}</KeepCase> }]} aria-label={W.heading} />
      </div>
    ) : null,
    storage: (name) => (
      <span className="kat__stored">
        <KeepCase>{name}</KeepCase>
        {known && (
          <Button
            variant="ghost"
            size="sm"
            disabled={!!on}
            onClick={() => {
              dialog.clear();
              page.clear();
              setFrom(name);
            }}
          >
            {W.move}
          </Button>
        )}
      </span>
    ),
    over,
    dialog: open ? (
      <MoveTitleDialog itemId={itemId} series={type === 'series'} from={from} busy={dialog.busy} banner={dialog.banner} onClose={close} onMove={move} />
    ) : null,
  };
}

// MoveTitleDialog is move: the storage the title goes to, what of it goes, and
// of a series how many episodes. from: the storage it lies on.
function MoveTitleDialog({
  itemId,
  series,
  from,
  busy,
  banner,
  onClose,
  onMove,
}: {
  itemId: string;
  series: boolean;
  from: string;
  busy: boolean;
  banner: ReactNode;
  onClose: () => void;
  onMove: (storage: string) => void;
}) {
  const names = useAsked<{ storages: { name: string }[] }>(MOVE_STORAGES_Q, {});
  const others = names.data?.storages.map((s) => s.name).filter((n) => n !== from) ?? [];
  // the first of the others is chosen as the dialog opens
  const [chosen, setChosen] = useState('');
  if (!chosen && others.length > 0) setChosen(others[0]);
  const plan = useAsked<{ movePlan: { sizeBytes: number; episodes: number } }>(MOVE_PLAN_Q, chosen ? { itemId, storage: chosen } : null);
  const to = plan.data?.movePlan;
  const options = others.map((n) => ({ label: n, value: n }));

  return (
    <Modal
      open
      onClose={onClose}
      title={W.moveTitle}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            {W.cancel}
          </Button>
          {/* closed until what it would move is said */}
          <Button size="sm" loading={busy} disabled={!to} onClick={() => onMove(chosen)}>
            {W.moveTitle}
          </Button>
        </>
      }
    >
      <div className="kat__form">
        <Field label={W.storage}>
          <Select value={chosen} options={chosen ? options : [{ label: '—', value: '' }]} disabled={busy} onChange={(e) => setChosen(e.target.value)} />
        </Field>
        {names.error ? (
          <AskFailed what="the storages" error={names.error} onRetry={names.retry} />
        ) : plan.error ? (
          <AskFailed what="the size" error={plan.error} onRetry={plan.retry} />
        ) : (
          <div aria-live="polite" aria-busy={!to || undefined}>
            <Facts
              aria-label={W.moveTitle}
              items={[
                { name: W.size, value: to ? bytesText(to.sizeBytes) : null },
                ...(series ? [{ name: W.episodes, value: to ? fmtCount(to.episodes) : null }] : []),
              ]}
            />
          </div>
        )}
        {banner}
      </div>
    </Modal>
  );
}
