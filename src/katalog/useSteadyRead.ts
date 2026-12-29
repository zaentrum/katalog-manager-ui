import { useCallback, useEffect, useRef, useState } from 'react';
import { useGql } from '../lib/gql';
import { steady, type Steady } from './steady';

export interface SteadyRead<T> {
  /** the last answer: a read that fails keeps it */
  data: T | null;
  /** why the last read failed, until one is answered or try again is pressed */
  error: string | null;
  /** something changed: reads now, or once the read that is out has ended */
  refetch: () => void;
  /** the time has come round: reads only while none is out */
  tick: () => void;
  /** try again */
  retry: () => void;
}

/** useSteadyRead runs a query as steady has it: unlike useQuery it never calls
 *  a read off for a newer one, so a slow answer is shown, and it gives up past
 *  the limit. */
export function useSteadyRead<T>(query: string | null, variables?: Record<string, unknown>): SteadyRead<T> {
  const gql = useGql();
  const gqlRef = useRef(gql);
  gqlRef.current = gql;
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  const handle = useRef<Steady | null>(null);
  const vars = variables ? JSON.stringify(variables) : undefined;
  useEffect(() => {
    // null: nothing to ask
    if (query === null) return;
    const h = steady<T>((signal) => gqlRef.current<T>(query, vars === undefined ? undefined : (JSON.parse(vars) as Record<string, unknown>), undefined, signal), {
      data: (data) => setState({ data, error: null }),
      error: (error) => setState((was) => ({ data: was.data, error })),
    });
    handle.current = h;
    h.read();
    return () => {
      handle.current = null;
      h.stop();
    };
  }, [query, vars]);
  const refetch = useCallback(() => handle.current?.read(), []);
  const tick = useCallback(() => handle.current?.tick(), []);
  const retry = useCallback(() => {
    setState((was) => ({ data: was.data, error: null }));
    handle.current?.read();
  }, []);
  return { ...state, refetch, tick, retry };
}
