import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Banner, Facts, toast } from '@nalet/design-system';
import { DialogSend, attempt, failedAs, shownOf, submit, type Away, type Fact, type Problem, type Sink } from './outcome';
import type { DeleteFiles, DeleteResult } from './deletion';
import type { Answer } from './words';

// The sink that lives above the views (the layout's): where a dialog's
// failure goes once its view was left too, so it shows where the admin is.
// Null outside the layout.
export const AboveViews = createContext<Sink | null>(null);

// ProblemBanner is a problem as the design system's banner: what could not be
// done, its facts (or the server's words) under details.
export function ProblemBanner({ problem, onDismiss }: { problem: Problem; onDismiss?: () => void }) {
  return (
    <Banner
      state={problem.state ?? 'error'}
      details={problem.facts ? <Facts items={problem.facts} aria-label={`${problem.text}, details`} /> : (problem.details ?? undefined)}
      onDismiss={onDismiss}
    >
      {problem.text}
    </Banner>
  );
}

// useOutcome shows an action's answer as the design system does: a toast for
// what it did, a banner for what could not be done, standing until it is
// dismissed or the next answer comes. A dialog has its own (inDialog), so its
// failure shows inside it, and takes the focus: the button that sent it is
// disabled while it sends, and the focus would otherwise fall out of the
// dialog to the page.
export function useOutcome(inDialog = false, focusMain = false): {
  // done: the toast with text; not done: the banner with text
  show: (done: boolean, text: string, details?: string | null) => void;
  // an action that failed on its way: the banner, asked's sentence first
  fail: (e: unknown, asked?: string | null, also?: readonly Fact[]) => void;
  // an action done in part: the warning banner, its counts under details
  partly: (text: string, facts: readonly { name: string; value: string }[], state?: 'warning' | 'success') => void;
  clear: () => void;
  // run an action: its answer is a toast, or the banner asked (words of
  // couldn't) with details; true where it was done
  attempt: (asked: string, run: () => Promise<Answer>) => Promise<boolean>;
  // a dialog's send: as attempt, and close is called only where it was done
  // (away: where the dialog can be left meanwhile, a failure goes to the page's sink)
  submit: (asked: string, run: () => Promise<Answer>, close: () => void, away?: Away) => Promise<boolean>;
  // what an action reports to, for a dialog's away
  sink: Sink;
  banner: ReactNode;
} {
  const [problem, setProblem] = useState<Problem | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  // a new problem in a dialog takes the focus to the banner, inside the dialog
  useEffect(() => {
    if (inDialog && problem) holder.current?.focus();
  }, [inDialog, problem]);
  const show = useCallback((done: boolean, text: string, details: string | null = null) => {
    const s = shownOf(done, text, details);
    if (s.toast) toast(s.toast, { state: 'success' });
    setProblem(s.banner);
  }, []);
  const fail = useCallback((e: unknown, asked: string | null = null, also: readonly Fact[] = []) => setProblem(failedAs(asked, e, also)), []);
  const partly = useCallback(
    (text: string, facts: readonly { name: string; value: string }[], state: 'warning' | 'success' = 'warning') =>
      setProblem({ text, details: null, facts, state }),
    [],
  );
  const clear = useCallback(() => setProblem(null), []);
  const run = useCallback((asked: string, act: () => Promise<Answer>) => attempt({ show, fail, clear }, asked, act), [show, fail, clear]);
  const sink = useMemo(() => ({ show, fail, clear, partly }), [show, fail, clear, partly]);
  const send = useCallback(
    (asked: string, act: () => Promise<Answer>, close: () => void, away?: Away) => submit(sink, asked, act, close, away),
    [sink],
  );
  // a banner of a dialog, dismissed: the focus goes to the dialog's first
  // field, else the dialog itself, not to the page behind it
  // (focusMain: a banner above the views, dismissed: the focus goes to the
  // main region, not to the body once the button is gone)
  const dismiss = useCallback(() => {
    const dialog = inDialog ? holder.current?.closest<HTMLElement>('[role="dialog"]') : null;
    const main = focusMain ? holder.current?.closest<HTMLElement>('main') : null;
    clear();
    if (dialog) {
      requestAnimationFrame(() => {
        const field = dialog.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
        (field ?? dialog).focus();
      });
    } else if (main) {
      requestAnimationFrame(() => main.focus());
    }
  }, [inDialog, focusMain, clear]);
  const banner = problem ? (
    <div ref={holder} tabIndex={-1} className="kat__banner-holder">
      <ProblemBanner problem={problem} onDismiss={dismiss} />
    </div>
  ) : null;
  return { show, fail, partly, clear, attempt: run, submit: send, sink, banner };
}

function noop() {}

/** What a dialog's send does with an answer that comes after its limit. late:
 *  it was done; page is where the dialog's outcome goes now (true: said here,
 *  nothing more to do). lost: it was refused, which is said all the same;
 *  called before. */
export interface AfterLimit {
  late?: (page: Sink) => boolean | void;
  lost?: () => void;
}

// useDialog is a dialog's send, for every dialog of the console, owned by the
// view that opens it and not by the dialog (which unmounts when it is left):
// its busy flag, so a dialog left and opened again shows the send under way
// and cannot send a second time; and its outcome, which is the dialog's
// while it is open (open: the view's own flag) and the page's (page: a
// failure is its banner, a success a toast) once it has been left.
// landed: what the view does where a send of this key, started by an earlier
// visit of the view, was done while this dialog is open (close it, read again
// what the first visit would have); a failure of it shows in this dialog.
export function useDialog(open: boolean, page: Sink, key: string, landed: () => void = noop): {
  busy: boolean;
  banner: ReactNode;
  clear: () => void;
  // the dialog's send; close is called where it was done; false for a send
  // refused because one is under way
  send: (asked: string, run: () => Promise<Answer>, close: () => void, after?: AfterLimit) => Promise<boolean>;
  // a delete's send: closes the dialog once it was done and hands the list
  // what was deleted
  sendDelete: (
    asked: string,
    title: string,
    what: DeleteFiles,
    run: () => Promise<DeleteResult>,
    after: Parameters<DialogSend['sendDelete']>[7],
  ) => Promise<boolean>;
} {
  const out = useOutcome(true);
  const above = useContext(AboveViews);
  // what needs no React is DialogSend's (outcome.ts): this holds one for as
  // long as the view lives; the gate is not its own but the console's, by
  // key (the action and its target), so it outlives the view, and this
  // mirrors its busy flag
  const [box] = useState(() => new DialogSend(open, key));
  box.setOpen(open);
  box.setKey(key);
  box.receives(out.sink, landed);
  // a view that is gone (a tab left) has no dialog open either
  useEffect(() => {
    box.enter();
    return () => box.leave();
  }, [box]);
  const busy = useSyncExternalStore(box.subscribe, () => box.busy, () => box.busy);
  const dialog = out.sink;
  const send = useCallback(
    (asked: string, run: () => Promise<Answer>, close: () => void, after?: AfterLimit) =>
      box.send(dialog, page, above, asked, run, close, undefined, after?.late, after?.lost),
    [box, dialog, page, above],
  );
  const sendDelete = useCallback(
    (
      asked: string,
      title: string,
      what: DeleteFiles,
      run: () => Promise<DeleteResult>,
      after: Parameters<DialogSend['sendDelete']>[7],
    ) => box.sendDelete(dialog, page, above, asked, title, what, run, after),
    [box, dialog, page, above],
  );
  // opening a dialog or clearing it also takes away a failure shown above the views
  const clear = useCallback(() => box.clear(dialog, above), [box, dialog, above]);
  return { busy, banner: out.banner, clear, send, sendDelete };
}
