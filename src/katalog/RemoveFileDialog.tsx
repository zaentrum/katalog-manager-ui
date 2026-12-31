import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Banner, Button, Field, Input, KeepCase, Modal } from '@nalet/design-system';
import { Trash2 } from 'lucide-react';
import { codeOf } from '../lib/errors';
import { useGql } from '../lib/gql';
import { changedSince, chosen, deleteLabel, notSent, CHANGED_SINCE, type RemovalPreview } from './removal';
import { RemovalBody, useRemovalPreview } from './RemovalDialog';
import { confirmsTitle, deletesFromDisk, deletionCounts, deletionNotice, type DeleteResult, type DeletionNotice } from './deletion';
import { failureText } from './outcome';
import { MATCH_WORDS as W, REMOVAL_WORDS, couldnt, type Answer } from './words';
import { REMOVE_FILE, withoutPaths } from './wrong';

// what a delete that failed could not delete, as the title's page says it
const THE_TITLE = 'the title';

// The dialog delete, opened from match by hand where the file is another one
// than what the title was matched to: the media files ticked, what goes and
// what stays, the title to type, as delete has them. What it sends says that
// the file was wrong, with what the match dialog saw of the title. No line of
// it names a file or a folder.

export interface RemoveFileProps {
  id: string;
  type: string;
  title: string;
  // what the match dialog saw of the title
  seen: string;
  busy: boolean;
  banner: ReactNode;
  // the view's gate of this title's removal (useDialog.send)
  send: (asked: string, run: () => Promise<Answer>, close: () => void) => Promise<boolean>;
  onClose: () => void;
  // the title changed: back to the match dialog, which reads it anew
  onReload: () => void;
  // the title is gone; startedOn: the address the removal was sent from
  onRemoved: (notice: DeletionNotice, startedOn: string) => void;
}

export function RemoveFileDialog({ id, type, title, seen, busy, banner, send, onClose, onReload, onRemoved }: RemoveFileProps) {
  const gql = useGql();
  const ask = useRef(gql);
  ask.current = gql;
  const removal = useRemovalPreview(id, true);
  // the files go unless unticked: the file is why the title is removed
  const [files, setFiles] = useState(true);
  const [packages, setPackages] = useState(false);
  const [typed, setTyped] = useState('');
  const [changed, setChanged] = useState<string | null>(null);
  const saidBox = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const there = useRef(true);
  useEffect(() => {
    there.current = true;
    return () => {
      there.current = false;
    };
  }, []);

  // a title whose original is gone has its package as its file
  const only = removal.preview.state === 'ready' && removal.preview.preview.files === 0 && removal.preview.preview.packages > 0;
  useEffect(() => {
    if (only) setPackages(true);
  }, [only]);
  useEffect(() => {
    if (changed !== null) saidBox.current?.focus();
  }, [changed]);
  // the focus comes in with the dialog, and stays where a send turns its
  // button off
  useEffect(() => {
    const box = body.current?.closest<HTMLElement>('[role="dialog"]');
    const at = document.activeElement;
    if (box && (!box.contains(at) || at?.matches(':disabled'))) box.focus();
  });

  const ready: RemovalPreview | null = removal.preview.state === 'ready' ? removal.preview.preview : null;
  const asked = chosen({ files, packages }, removal.preview);
  const fromDisk = deletesFromDisk(asked);
  const waits = !ready || !!ready.refused || changed !== null || (fromDisk && !confirmsTitle(typed, title));

  async function remove() {
    if (!ready || waits) return;
    let notice: DeletionNotice | null = null;
    const startedOn = window.location.pathname;
    await send(
      couldnt('delete', THE_TITLE),
      async () => {
        try {
          // nothing is sent where what goes is no longer what was shown
          if (fromDisk && changedSince(ready, await removal.reread())) throw notSent();
          const d = await ask.current<{ deleteItem: DeleteResult }>(REMOVE_FILE, {
            id,
            f: asked.files,
            p: asked.packages,
            n: ready.episodes,
            seen,
          });
          const result = { ...d.deleteItem, errors: withoutPaths(d.deleteItem.errors ?? []) };
          notice = deletionNotice(title, asked, result);
          const partly = d.deleteItem.errors?.length
            ? {
                text: REMOVAL_WORDS.partly,
                facts: [...deletionCounts(asked, result), ...result.errors.map((value) => ({ name: 'error', value }))],
              }
            : undefined;
          return { done: true, text: W.fileRemoved, partly };
        } catch (e) {
          const code = codeOf(e);
          const said = failureText(e);
          if (code === 'MATCH_CHANGED' && there.current) {
            setChanged(said);
            return { done: false, text: '', quiet: true };
          }
          if (code === 'EPISODES_CHANGED' || code === 'REMOVAL_UNFINISHED') removal.reload();
          if (code === 'EPISODES_CHANGED' || code === 'REMOVAL_UNFINISHED' || code === CHANGED_SINCE) setTyped('');
          // words that name a file or a folder are not shown
          if (!withoutPaths([said]).length) return { done: false, text: '', details: null };
          throw e;
        }
      },
      () => notice && onRemoved(notice, startedOn),
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      className="kat__remove-modal"
      title={
        <>
          {REMOVAL_WORDS.delete} <KeepCase>{title}</KeepCase>
        </>
      }
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            {W.cancel}
          </Button>
          <Button size="sm" variant="danger" leading={<Trash2 size={13} />} loading={busy} disabled={waits} onClick={() => void remove()}>
            {deleteLabel(type, asked)}
          </Button>
        </>
      }
    >
      <div className="kat__form" ref={body}>
        {changed !== null && (
          <div ref={saidBox} tabIndex={-1} className="kat__banner-holder">
            <Banner
              state="warning"
              actions={
                <Button variant="ghost" size="sm" onClick={onReload}>
                  {W.reload}
                </Button>
              }
            >
              {W.changed}
            </Banner>
          </div>
        )}
        <RemovalBody
          type={type}
          preview={removal.preview}
          asked={asked}
          before={null}
          busy={busy}
          paths={[]}
          quiet
          onTick={(what, on) => (what === 'files' ? setFiles : setPackages)(on)}
          onRetry={removal.reload}
        />
        {fromDisk && (
          // the label keeps the title's case: it is what must be typed
          <div className="kat__confirm">
            <Field label={`type “${title}” to delete it and its files`}>
              <Input value={typed} autoComplete="off" disabled={busy} onChange={(e) => setTyped(e.target.value)} />
            </Field>
          </div>
        )}
        {banner}
      </div>
    </Modal>
  );
}
