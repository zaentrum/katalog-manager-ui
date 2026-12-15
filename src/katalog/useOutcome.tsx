import { useCallback, useState, type ReactNode } from 'react';
import { Banner, toast } from '@nalet/design-system';
import { attempt, failedAs, shownOf, submit, type Problem } from './outcome';
import { Facts } from './Facts';
import type { Answer } from './words';

// useOutcome shows an action's answer as the design system does: a toast for
// what it did, a banner for what could not be done, standing until it is
// dismissed or the next answer comes. A dialog has its own, so its failure
// shows inside it.
export function useOutcome(): {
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
  submit: (asked: string, run: () => Promise<Answer>, close: () => void) => Promise<boolean>;
  banner: ReactNode;
} {
  const [problem, setProblem] = useState<Problem | null>(null);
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
  const send = useCallback(
    (asked: string, act: () => Promise<Answer>, close: () => void) => submit({ show, fail, clear }, asked, act, close),
    [show, fail, clear],
  );
  const banner = problem ? (
    <Banner
      state={problem.state ?? 'error'}
      details={problem.facts ? <Facts facts={problem.facts} label={`${problem.text}, details`} /> : (problem.details ?? undefined)}
      onDismiss={clear}
    >
      {problem.text}
    </Banner>
  ) : null;
  return { show, fail, partly, clear, attempt: run, submit: send, banner };
}
