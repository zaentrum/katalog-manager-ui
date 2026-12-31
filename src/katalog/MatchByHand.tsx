import { useCallback, useState, type ReactNode } from 'react';
import { MatchDialog } from './MatchDialog';
import type { Sink } from './outcome';
import { useDialog } from './useOutcome';

// Match by hand, for a view that opens it: the dialog of one title at a time,
// its send the view's (useDialog), so a dialog left and opened again shows the
// send under way, and a failure of a left one shows on the page.

interface Target {
  id: string;
  open: boolean;
  // each opening is a dialog of its own, which reads all anew
  opening: number;
}

interface HostProps {
  target: Target;
  page: Sink;
  onClose: () => void;
  onDone: () => void;
  onChanged: () => void;
}

// one title's: it stays when the dialog is left, so that a send under way has
// somewhere to report to
function Host({ target, page, onClose, onDone, onChanged }: HostProps) {
  const dialog = useDialog(target.open, page, `match ${target.id}`, () => {
    onClose();
    onDone();
  });
  return target.open ? (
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
    />
  ) : null;
}

/** open opens the dialog of a title; node is to be drawn by the view. changed:
 *  the title matched, or one that may have changed, is read again. */
export function useMatchByHand(page: Sink, changed: () => void): { open: (id: string) => void; node: ReactNode } {
  const [target, setTarget] = useState<Target | null>(null);
  const open = useCallback(
    (id: string) => {
      page.clear();
      setTarget((t) => ({ id, open: true, opening: (t?.opening ?? 0) + 1 }));
    },
    [page],
  );
  const node = target ? (
    <Host
      key={target.id}
      target={target}
      page={page}
      // only this title's: a send of another, done late, closes nothing
      onClose={() => setTarget((t) => (t && t.id === target.id ? { ...t, open: false } : t))}
      onDone={changed}
      onChanged={changed}
    />
  ) : null;
  return { open, node };
}
