import { useCallback, useState, type ReactNode } from 'react';
import type { DeletionNotice } from './deletion';
import { MatchDialog } from './MatchDialog';
import type { Sink } from './outcome';
import { RemoveFileDialog } from './RemoveFileDialog';
import { useDialog } from './useOutcome';

// Match by hand, for a view that opens it: the dialog of one title at a time,
// its send the view's (useDialog), so a dialog left and opened again shows the
// send under way, and a failure of a left one shows on the page. The dialog
// delete of a wrong file takes its place (K.C51), and an episode's dialog
// gives way to its series'.

interface Removing {
  type: string;
  title: string;
  // what the match dialog saw of the title
  seen: string;
}

interface Target {
  id: string;
  open: boolean;
  // each opening is a dialog of its own, which reads all anew
  opening: number;
  // the dialog delete stands in the match dialog's place
  remove?: Removing;
}

interface HostProps {
  target: Target;
  page: Sink;
  onClose: () => void;
  onDone: () => void;
  onChanged: () => void;
  onSeries: (seriesId: string) => void;
  onRemove: (removing: Removing | undefined) => void;
  onRemoved: (notice: DeletionNotice, startedOn: string) => void;
}

// one title's: it stays when the dialog is left, so that a send under way has
// somewhere to report to
function Host({ target, page, onClose, onDone, onChanged, onSeries, onRemove, onRemoved }: HostProps) {
  const landed = () => {
    onClose();
    onDone();
  };
  const dialog = useDialog(target.open && !target.remove, page, `match ${target.id}`, landed);
  const removal = useDialog(target.open && !!target.remove, page, `remove ${target.id}`, landed);
  if (!target.open) return null;
  if (target.remove) {
    return (
      <RemoveFileDialog
        id={target.id}
        {...target.remove}
        busy={removal.busy}
        banner={removal.banner}
        send={removal.send}
        onClose={onClose}
        onReload={() => onRemove(undefined)}
        onChanged={onChanged}
        onRemoved={(notice, startedOn) => {
          onClose();
          onRemoved(notice, startedOn);
        }}
      />
    );
  }
  return (
    <MatchDialog
      key={target.opening}
      id={target.id}
      busy={dialog.busy}
      banner={dialog.banner}
      clear={dialog.clear}
      send={dialog.send}
      onClose={onClose}
      onDone={onDone}
      onChanged={onChanged}
      onSeries={onSeries}
      onRemoveFile={(removing) => {
        removal.clear();
        onRemove(removing);
      }}
    />
  );
}

/** open opens the dialog of a title; node is to be drawn by the view. changed:
 *  the title matched, answered, or one that may have changed, is read again.
 *  removed: the title was removed with its wrong file; without it that is a
 *  change like any other. */
export function useMatchByHand(
  page: Sink,
  changed: () => void,
  removed?: (notice: DeletionNotice, startedOn: string) => void,
): { open: (id: string) => void; node: ReactNode; isOpen: boolean } {
  const [target, setTarget] = useState<Target | null>(null);
  const open = useCallback(
    (id: string) => {
      page.clear();
      setTarget((t) => ({ id, open: true, opening: (t?.opening ?? 0) + 1 }));
    },
    [page],
  );
  // only this title's: a send of another, done late, changes nothing of it
  const mine = (change: (t: Target) => Target) => setTarget((t) => (t && t.id === target?.id ? change(t) : t));
  const node = target ? (
    <Host
      key={target.id}
      target={target}
      page={page}
      onClose={() => mine((t) => ({ ...t, open: false }))}
      onDone={changed}
      onChanged={changed}
      onSeries={open}
      // back from delete the match dialog is a new one, which reads all anew
      onRemove={(remove) => mine((t) => ({ ...t, remove, opening: t.opening + 1 }))}
      onRemoved={removed ?? changed}
    />
  ) : null;
  return { open, node, isOpen: !!target?.open };
}
