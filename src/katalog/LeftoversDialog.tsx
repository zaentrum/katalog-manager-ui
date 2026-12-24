import { useCallback, useEffect, useState } from 'react';
import { Banner, Button, DateCell, Facts, KeepCase, Modal, Spinner, Table, Text } from '@nalet/design-system';
import type { TableColumn } from '@nalet/design-system';
import { Trash2 } from 'lucide-react';
import { useGql } from '../lib/gql';
import { codeOf } from '../lib/errors';
import { fmtBytes } from './compliance';
import { limited } from './outcome';
import { useDialog } from './useOutcome';
import type { Sink } from './outcome';
import { CouldntLoad } from './States';
import { LEFTOVER_WORDS as W, couldnt } from './words';
import {
  LEFTOVERS_OF_Q,
  REMOVABLE,
  REMOVE_LEFTOVERS,
  goingChanged,
  goingOf,
  leftoverState,
  partlyRemoved,
  type Leftover,
  type LeftoverPage,
  type LeftoverRemoval,
} from './leftovers';

interface Shown {
  rows: Leftover[];
  unread: string[];
}

// every folder of one title, however many pages they are
async function readTitle(gql: ReturnType<typeof useGql>, id: string): Promise<Shown> {
  const rows: Leftover[] = [];
  for (;;) {
    const d = await gql<{ leftovers: LeftoverPage }>(LEFTOVERS_OF_Q, { id, offset: rows.length });
    rows.push(...d.leftovers.rows);
    if (rows.length >= d.leftovers.total || d.leftovers.rows.length === 0) return { rows, unread: d.leftovers.unread };
  }
}

// The question before a title's leftovers are removed: the folders that go and
// their sizes, those that stay and why, and those that could not be read. A
// removal takes every removable folder of the title, so the title's are read
// here, whatever page the list is on; and they are read again before the send,
// which happens only where what goes is still what is shown.
export function LeftoversDialog({ row, page, onClose, onChanged }: { row: Leftover; page: Sink; onClose: () => void; onChanged: () => void }) {
  const gql = useGql();
  const [shown, setShown] = useState<Shown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [round, setRound] = useState(0);
  const dialog = useDialog(true, page, `removeLeftovers/${row.titleId}`, onChanged);

  useEffect(() => {
    let live = true;
    setError(null);
    limited(() => readTitle(gql, row.titleId)).then(
      (s) => live && setShown(s),
      (e) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
    // gql changes with the token: what is on screen stays
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.titleId, round]);
  const retry = useCallback(() => setRound((n) => n + 1), []);

  const going = goingOf(shown?.rows ?? []);
  const staying = (shown?.rows ?? []).filter((r) => r.state !== REMOVABLE);

  async function remove() {
    if (!shown) return;
    setChanged(false);
    await dialog.send(
      couldnt('remove', 'the leftovers'),
      async () => {
        const now = await readTitle(gql, row.titleId);
        if (goingChanged(shown.rows, now.rows)) {
          setShown(now);
          setChanged(true);
          onChanged();
          return { done: false, text: '', quiet: true };
        }
        let res: { removeLeftovers: LeftoverRemoval };
        try {
          res = await gql<{ removeLeftovers: LeftoverRemoval }>(REMOVE_LEFTOVERS, { id: row.titleId });
        } catch (e) {
          // the server's own refusal: its words, and what is there now
          onChanged();
          retry();
          if (!codeOf(e) || codeOf(e) === 'CATALOG_BUSY') throw e;
          return { done: false, text: '', details: e instanceof Error ? e.message : String(e) };
        }
        onChanged();
        const partly = partlyRemoved(now.rows, res.removeLeftovers);
        return partly ? { done: true, text: '', partly } : { done: true, text: W.removed };
      },
      onClose,
    );
  }

  const goingCols: TableColumn<Leftover>[] = [
    { key: 'path', header: W.folder, render: (r) => <span className="kat__mono kat__break">{r.path}</span> },
    { key: 'sizeBytes', header: W.size, align: 'right', render: (r) => <span className="kat__num">{fmtBytes(r.sizeBytes)}</span> },
  ];
  const stayingCols: TableColumn<Leftover>[] = [
    goingCols[0],
    { key: 'state', header: W.state, render: (r) => leftoverState(r.state).text },
  ];

  return (
    <Modal
      open
      onClose={onClose}
      title={W.dialog}
      width={560}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            {W.cancel}
          </Button>
          <Button size="sm" variant="danger" className="kat__btn-destroy" loading={dialog.busy} disabled={going.length === 0 || !!error} onClick={() => void remove()}>
            <Trash2 size={13} /> {W.remove}
          </Button>
        </>
      }
    >
      <div className="kat__form">
        <Facts
          items={[
            { name: W.title, value: row.title ? <KeepCase>{row.title}</KeepCase> : null },
            { name: W.removedOn, value: row.removedAt ? <DateCell value={row.removedAt} /> : null },
          ]}
          aria-label={W.dialog}
        />
        {changed && <Banner state="warning">{W.changed}</Banner>}
        {error ? (
          <CouldntLoad what="the leftovers" error={error} onRetry={retry} size="sm" headingLevel={3} />
        ) : !shown ? (
          <div role="status">
            <Spinner size={12} /> <Text variant="muted">{W.loading}</Text>
          </div>
        ) : (
          <>
            <Text variant="dim">{W.whatGoes}</Text>
            {going.length > 0 ? (
              <Table columns={goingCols} rows={going} rowKey={(r) => r.path} dense aria-label={W.whatGoes} />
            ) : (
              <Text>{W.nothing}</Text>
            )}
            {staying.length > 0 && (
              <>
                <Text variant="dim">{W.whatStays}</Text>
                <Table columns={stayingCols} rows={staying} rowKey={(r) => r.path} dense aria-label={W.whatStays} />
              </>
            )}
            {shown.unread.length > 0 && (
              <Facts items={shown.unread.map((path) => ({ name: W.notRead, value: <span className="kat__mono kat__break">{path}</span> }))} aria-label={W.notRead} />
            )}
          </>
        )}
        {dialog.banner}
      </div>
    </Modal>
  );
}
