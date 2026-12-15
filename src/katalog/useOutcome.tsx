import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Banner, Facts, toast } from '@nalet/design-system';
import { Gate, attempt, failedAs, pageFor, shownOf, submit, type Away, type Problem, type Sink } from './outcome';
import type { Answer } from './words';

// The sink that lives above the views (the layout's): where a dialog's
// failure goes once its view was left too, so it shows where the admin is.
// Null outside the layout.
export const AboveViews = createContext<Sink | null>(null);

// useOutcome shows an action's answer as the design system does: a toast for
// what it did, a banner for what could not be done, standing until it is
// dismissed or the next answer comes. A dialog has its own (inDialog), so its
// failure shows inside it, and takes the focus: the button that sent it is
// disabled while it sends, and the focus would otherwise fall out of the
// dialog to the page.
export function useOutcome(inDialog = false): {
  // done: the toast with text; not done: the banner with text
  show: (done: boolean, text: string, details?: string | null) => void;
  // an action that failed on its way: the banner, asked's sentence first
  fail: (e: unknown, asked?: string | null) => void;
  // an action done in part: the warning banner, its counts under details
  partly: (text: string, facts: readonly { name: string; value: string }[]) => void;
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
  const fail = useCallback((e: unknown, asked: string | null = null) => setProblem(failedAs(asked, e)), []);
  const partly = useCallback(
    (text: string, facts: readonly { name: string; value: string }[]) => setProblem({ text, details: null, facts, state: 'warning' }),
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
  const dismiss = useCallback(() => {
    const dialog = inDialog ? holder.current?.closest<HTMLElement>('[role="dialog"]') : null;
    clear();
    if (dialog) {
      requestAnimationFrame(() => {
        const field = dialog.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
        (field ?? dialog).focus();
      });
    }
  }, [inDialog, clear]);
  const banner = problem ? (
    <div ref={holder} tabIndex={-1} className="kat__banner-holder">
      <Banner
        state={problem.state ?? 'error'}
        details={problem.facts ? <Facts items={problem.facts} aria-label={`${problem.text}, details`} /> : (problem.details ?? undefined)}
        onDismiss={dismiss}
      >
        {problem.text}
      </Banner>
    </div>
  ) : null;
  return { show, fail, partly, clear, attempt: run, submit: send, sink, banner };
}

// useDialog is a dialog's send, for every dialog of the console, owned by the
// view that opens it and not by the dialog (which unmounts when it is left):
// its busy flag, so a dialog left and opened again shows the send under way
// and cannot send a second time; and its outcome, which is the dialog's
// while it is open (open: the view's own flag) and the page's (page: a
// failure is its banner, a success a toast) once it has been left.
export function useDialog(open: boolean, page: Sink): {
  busy: boolean;
  banner: ReactNode;
  clear: () => void;
  // the dialog's send; close is called where it was done; false for a send
  // refused because one is under way
  send: (asked: string, run: () => Promise<Answer>, close: () => void) => Promise<boolean>;
} {
  const out = useOutcome(true);
  const above = useContext(AboveViews);
  const [busy, setBusy] = useState(false);
  const gate = useRef(new Gate()).current;
  const here = useRef(open);
  here.current = open;
  // a view that is gone (a tab left) has no dialog open either
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // where a left dialog reports: its view's page, or above the views once
  // the view is gone too (read when the answer comes, not when the send starts)
  const away = useMemo<Away>(
    () => ({
      open: () => here.current && mounted.current,
      get page() {
        return pageFor(mounted.current, page, above);
      },
    }),
    [page, above],
  );
  const submit = out.submit;
  const send = useCallback(
    async (asked: string, run: () => Promise<Answer>, close: () => void) => {
      const r = await gate.through(async () => {
        setBusy(true);
        try {
          return await submit(asked, run, close, away);
        } finally {
          setBusy(false);
        }
      });
      return r.sent ? r.value : false;
    },
    [gate, submit, away],
  );
  return { busy, banner: out.banner, clear: out.clear, send };
}
