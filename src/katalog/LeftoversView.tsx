import { useCallback, useRef, useState } from 'react';
import { ActionMenu, DataTable, DateCell, EmptyState, Facts, Heading, KeepCase, Status } from '@nalet/design-system';
import type { DataTableColumn } from '@nalet/design-system';
import { Trash2 } from 'lucide-react';
import { useGql } from '../lib/gql';
import { codeOf } from '../lib/errors';
import { fmtBytes } from './compliance';
import { askPlaced, placeOf } from './files';
import { LeftoversDialog, readTitle, type Question } from './LeftoversDialog';
import { listNumbers } from './lists';
import { PathText } from './PathText';
import { ListFooter } from './ListParts';
import type { ReadPage } from './paged';
import { CouldntLoad, Loading, ReadFailed } from './States';
import { LEFTOVERS_POPIN } from './tables';
import { useDialog, useOutcome } from './useOutcome';
import { usePagedList } from './usePagedList';
import {
  LEFTOVERS_Q,
  REMOVABLE,
  REMOVE_LEFTOVERS,
  folderText,
  goingChanged,
  leftoverKind,
  leftoverState,
  partlyRemoved,
  unreadFolders,
  type Leftover,
  type LeftoverPage,
  type LeftoverRemoval,
} from './leftovers';
import { LEFTOVER_WORDS as W, actionsFor, couldnt } from './words';

const NO_QUESTION = {};

// LeftoversView is what removals left behind: folders of titles the catalog no
// longer has. A removable one can be removed, after the question that shows
// what goes. It is not read again on the catalog's events: each read walks the
// disks.
export function LeftoversView() {
  const gql = useGql();
  const gqlRef = useRef(gql);
  gqlRef.current = gql;
  // the folders that could not be read, of the newest read
  const [unread, setUnread] = useState<string[]>([]);
  const [asked, setAsked] = useState<Leftover | null>(null);
  const outcome = useOutcome();

  // katalog-manager pages by offset: the cursor is the offset
  const reader: ReadPage<Leftover> = async ({ first, after }) => {
    const offset = after ? Number(after) : 0;
    const { leftovers } = await askPlaced<{ leftovers: LeftoverPage }>(gqlRef.current, LEFTOVERS_Q, { first, offset });
    setUnread(unreadFolders(leftovers));
    const end = offset + leftovers.rows.length;
    return { rows: leftovers.rows, total: leftovers.total, nextCursor: end < leftovers.total && leftovers.rows.length > 0 ? String(end) : null };
  };

  const { list, paged, current, key, more, retryMore, retryRead, table, showMore, readAgain } = usePagedList<Leftover, typeof NO_QUESTION>({
    idOf: (r) => r.path,
    vars: NO_QUESTION,
    ready: true,
    reader,
    links: 'tbody tr[data-nc-item]',
    live: false,
  });
  const reread = useCallback(() => list.refresh(), [list]);
  // the question's send is the view's, so a question left meanwhile still reports
  const removeDialog = useDialog(!!asked, outcome.sink, `removeLeftovers/${asked?.titleId ?? ''}`, () => {
    setAsked(null);
    reread();
  });

  // remove what the question showed, where it is still what goes
  function remove(id: string, shown: Leftover[], question: Question) {
    void removeDialog.send(
      couldnt('remove', 'the leftovers'),
      async () => {
        const now = await readTitle(gql, id);
        if (goingChanged(shown, now.rows)) {
          question.changed(now);
          reread();
          return { done: false, text: '', quiet: true };
        }
        let res: { removeLeftovers: LeftoverRemoval };
        try {
          res = await askPlaced<{ removeLeftovers: LeftoverRemoval }>(gql, REMOVE_LEFTOVERS, { id });
        } catch (e) {
          // the server's own refusal: its words, and what is there now
          reread();
          question.again();
          if (!codeOf(e) || codeOf(e) === 'CATALOG_BUSY') throw e;
          return { done: false, text: '', details: e instanceof Error ? e.message : String(e) };
        }
        reread();
        const partly = partlyRemoved(now.rows, res.removeLeftovers);
        return partly ? { done: true, text: '', partly } : { done: true, text: W.removed };
      },
      () => setAsked(null),
    );
  }

  const rows = paged.rows;
  const failed = paged.error;
  const { footer } = listNumbers(paged, { current, older: false, filtering: false });

  const columns: DataTableColumn<Leftover>[] = [
    { id: 'title', header: W.title, importance: 'high', cell: (r) => (r.title ? <span className="kat__break"><KeepCase>{r.title}</KeepCase></span> : '—') },
    { id: 'removedOn', header: W.removedOn, importance: 'medium', cell: (r) => <DateCell value={r.removedAt} /> },
    { id: 'kind', header: W.kind, importance: 'low', cell: (r) => leftoverKind(r.kind) },
    { id: 'storage', header: W.storage, importance: 'medium', cell: (r) => placeOf(r.path, r.storage, r.storagePath).storage ?? '—' },
    { id: 'folder', header: W.folder, importance: 'medium', cell: (r) => <span className="kat__mono kat__break"><PathText path={placeOf(r.path, r.storage, r.storagePath).path} /></span> },
    { id: 'size', header: W.size, importance: 'low', align: 'right', cell: (r) => <span className="kat__num">{fmtBytes(r.sizeBytes)}</span> },
    // moves under the title with the medium columns: beside it, the table is
    // wider than a phone
    { id: 'state', header: W.state, importance: 'medium', cell: (r) => <Status {...leftoverState(r.state)} /> },
    {
      id: 'action',
      header: '',
      align: 'right',
      importance: 'high',
      cell: (r) =>
        r.state === REMOVABLE ? (
          <ActionMenu
            size="sm"
            label={actionsFor(folderText(r))}
            items={[
              {
                id: 'remove',
                label: W.remove,
                icon: <Trash2 size={13} />,
                onSelect: () => {
                  outcome.clear();
                  removeDialog.clear();
                  setAsked(r);
                },
              },
            ]}
          />
        ) : null,
    },
  ];

  const unreadFacts = unread.length > 0 && paged.read && (
    <Facts items={unread.map((path) => ({ name: W.notRead, value: <span className="kat__mono kat__break">{path}</span> }))} aria-label={W.notRead} />
  );
  // nothing listed while folders could not be read is not "no leftovers"
  const onlyUnread = paged.read && current && rows.length === 0 && unread.length > 0;

  return (
    <div className="kat__view">
      <Heading level={2}>{W.heading}</Heading>
      {outcome.banner}
      {failed && paged.read && <ReadFailed what="the leftovers" error={failed} retryRef={retryRead} onRetry={() => readAgain(() => list.refresh())} />}
      {failed && !paged.read ? (
        <CouldntLoad what="the leftovers" error={failed} retryRef={retryRead} onRetry={() => readAgain(() => list.show(key, reader))} />
      ) : paged.of === null || (!paged.read && rows.length === 0) ? (
        <Loading what="Loading the leftovers" />
      ) : onlyUnread ? null : (
        <div ref={table}>
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.path}
            aria-label={W.heading}
            popinBelow={LEFTOVERS_POPIN}
            dense
            rowDetails={(r) => <Facts items={[{ name: W.details, value: <span className="kat__break">{r.detail}</span> }]} aria-label={W.details} />}
            hasRowDetails={(r) => !!r.detail}
            loading={paged.reading !== null}
            empty={<EmptyState illustration="empty" size="sm" headingLevel={3} title={W.noLeftovers} />}
          />
        </div>
      )}
      {unreadFacts}
      <ListFooter footer={footer} what="the leftovers" loading={paged.moreAsked} error={paged.moreError} moreRef={more} retryRef={retryMore} onMore={showMore} />
      {asked && (
        <LeftoversDialog
          row={asked}
          dialog={removeDialog}
          onRemove={(shown, question) => remove(asked.titleId, shown, question)}
          onClose={() => setAsked(null)}
        />
      )}
    </div>
  );
}
