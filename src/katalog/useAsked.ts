import { useCallback, useEffect, useRef, useState } from 'react';
import { useGql } from '../lib/gql';
import { limited } from './outcome';
import { READ_LIMIT_MS } from './steady';

export interface Asked<T> {
  /** the answer to what is asked now; null while it is out */
  data: T | null;
  /** why it failed: the error itself, so that a refusal keeps its code */
  error: unknown;
  /** try again */
  retry: () => void;
}

/** useAsked asks what a dialog has chosen, and again with every other choice.
 *  An answer to an earlier choice is dropped; one that doesn't come in 30
 *  seconds has failed. variables null: nothing is asked. */
export function useAsked<T>(query: string, variables: Record<string, unknown> | null): Asked<T> {
  const gql = useGql();
  const gqlRef = useRef(gql);
  gqlRef.current = gql;
  const key = variables ? JSON.stringify(variables) : null;
  const [answer, setAnswer] = useState<{ of: string | null; data: T | null; error: unknown }>({ of: null, data: null, error: null });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (key === null) return;
    const call = new AbortController();
    let over = false;
    limited(() => gqlRef.current<T>(query, JSON.parse(key) as Record<string, unknown>, undefined, call.signal), READ_LIMIT_MS).then(
      (data) => {
        if (!over) setAnswer({ of: key, data, error: null });
      },
      (error: unknown) => {
        call.abort();
        if (!over) setAnswer({ of: key, data: null, error });
      },
    );
    return () => {
      over = true;
      call.abort();
    };
  }, [query, key, again]);
  const retry = useCallback(() => {
    setAnswer({ of: null, data: null, error: null });
    setAgain((n) => n + 1);
  }, []);
  const mine = key !== null && answer.of === key;
  return { data: mine ? answer.data : null, error: mine ? answer.error : null, retry };
}
