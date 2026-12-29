import { useCallback, useEffect, useRef, useState } from 'react';
import { useGql } from '../lib/gql';
import { useBackToFront } from '../lib/visible';
import { PROBE_Q, hasStoragesPage, noStorages, type Probe } from './storages';

export type StoragesPage = 'asking' | 'on' | 'off' | 'failed';

export interface StoragesPageState {
  page: StoragesPage;
  error: string;
  again: () => void;
}

// useStoragesPage says whether the console has the page storages: asked when
// catalog admin opens and when the window comes back. A katalog-manager that
// knows no storages has none, and says no error. A read that fails keeps what
// was last known; with nothing known it is failed, so that the page's address
// can say so and try again.
export function useStoragesPage(on: boolean): StoragesPageState {
  const gql = useGql();
  const gqlRef = useRef(gql);
  gqlRef.current = gql;
  const [state, setState] = useState<{ page: StoragesPage; error: string }>({ page: 'asking', error: '' });
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    gqlRef
      .current<Probe>(PROBE_Q)
      .then((d) => live && setState({ page: hasStoragesPage(d) ? 'on' : 'off', error: '' }))
      .catch((e) => {
        if (!live) return;
        const error = e instanceof Error ? e.message : String(e);
        if (noStorages(error)) setState({ page: 'off', error: '' });
        else setState((was) => (was.page === 'on' || was.page === 'off' ? was : { page: 'failed', error }));
      });
    return () => {
      live = false;
    };
  }, [on, round]);
  const again = useCallback(() => setRound((n) => n + 1), []);
  useBackToFront(again);
  return { ...state, again };
}
