import { useCallback, useEffect, useRef, useState } from 'react';
import { useGql } from '../lib/gql';
import { useBackToFront } from '../lib/visible';
import { steady, type Steady } from './steady';
import { PROBE_Q, VOLUMES_Q, hasStoragesPage, noStorages, type Probe, type VolumesData } from './storages';

export type StoragesPage = 'asking' | 'on' | 'off' | 'failed';

export interface StoragesPageState {
  page: StoragesPage;
  error: string;
  again: () => void;
}

// useStoragesPage says whether the console has the page storages: asked when
// catalog admin opens and when the window comes back. A katalog-manager that
// knows no storages has none, and says no error. A read that fails, or has no
// answer in time, keeps what was last known; with nothing known it is failed,
// so that the page's address can say so and try again.
export function useStoragesPage(on: boolean): StoragesPageState {
  const gql = useGql();
  const gqlRef = useRef(gql);
  gqlRef.current = gql;
  const [state, setState] = useState<{ page: StoragesPage; error: string }>({ page: 'asking', error: '' });
  const handle = useRef<Steady | null>(null);
  useEffect(() => {
    if (!on) return;
    const h = steady<boolean>(
      async (signal) => {
        const probe = await gqlRef.current<Probe>(PROBE_Q, undefined, undefined, signal);
        const known = hasStoragesPage(probe, null);
        if (known !== null) return known;
        // one storage and layout v2: only a further volume makes the page
        const volumes = await gqlRef.current<VolumesData>(VOLUMES_Q, undefined, undefined, signal);
        return !!hasStoragesPage(probe, volumes.folderChoices);
      },
      {
        data: (has) => setState({ page: has ? 'on' : 'off', error: '' }),
        error: (error) => {
          if (noStorages(error)) setState({ page: 'off', error: '' });
          else setState((was) => (was.page === 'on' || was.page === 'off' ? was : { page: 'failed', error }));
        },
      },
    );
    handle.current = h;
    h.read();
    return () => h.stop();
  }, [on]);
  const reread = useCallback(() => handle.current?.read(), []);
  // try again, on the failed state: it waits again until there is an answer
  const again = useCallback(() => {
    setState((was) => (was.page === 'failed' ? { page: 'asking', error: '' } : was));
    reread();
  }, [reread]);
  useBackToFront(reread);
  return { ...state, again };
}
