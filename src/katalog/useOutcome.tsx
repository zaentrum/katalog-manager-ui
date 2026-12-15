import { useCallback, useState, type ReactNode } from 'react';
import { Banner, toast } from '@nalet/design-system';
import { attempt, failedAs, shownOf, type Problem } from './outcome';
import type { Answer } from './words';

// useOutcome shows an action's answer as the design system does: a toast for
// what it did, a banner for what could not be done, standing until it is
// dismissed or the next answer comes.
export function useOutcome(): {
  // done: the toast with text; not done: the banner with text
  show: (done: boolean, text: string, details?: string | null) => void;
  // an action that failed on its way: the banner, asked's sentence first
  fail: (e: unknown, asked?: string | null) => void;
  clear: () => void;
  // run an action: its answer is a toast, or the banner asked (words of
  // couldn't) with details; true where it was done
  attempt: (asked: string, run: () => Promise<Answer>) => Promise<boolean>;
  banner: ReactNode;
} {
  const [problem, setProblem] = useState<Problem | null>(null);
  const show = useCallback((done: boolean, text: string, details: string | null = null) => {
    const s = shownOf(done, text, details);
    if (s.toast) toast(s.toast, { state: 'success' });
    setProblem(s.banner);
  }, []);
  const fail = useCallback((e: unknown, asked: string | null = null) => setProblem(failedAs(asked, e)), []);
  const clear = useCallback(() => setProblem(null), []);
  const run = useCallback((asked: string, act: () => Promise<Answer>) => attempt({ show, fail, clear }, asked, act), [show, fail, clear]);
  const banner = problem ? (
    <Banner state="error" details={problem.details ?? undefined} onDismiss={clear}>
      {problem.text}
    </Banner>
  ) : null;
  return { show, fail, clear, attempt: run, banner };
}
