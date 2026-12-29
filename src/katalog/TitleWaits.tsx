import { useMemo } from 'react';
import { Facts } from '@nalet/design-system';
import { useQuery } from '../lib/useQuery';
import { debounced, useCatalogStream, type CatalogNote } from '../lib/stream';
import { useRereadWhileWaiting } from './useRereadWhileWaiting';
import { waitFacts, waitsOf, type WaitingStep } from './waits';
import { WAIT_WORDS as W } from './words';

// Asked apart from the title: it is read again on its own while the title
// waits, and the rest of the page stays as it is.
const WAITS_Q = `query ItemWaits($id: ID!) {
  item(id: $id) { processingSteps { step status details } }
}`;

// TitleWaits says in a title's head what the title waits for; nothing where
// it waits for nothing or that can't be read. shown is false on the steps
// tab, which says it at the step: the title is read all the same.
export function TitleWaits({ itemId, shown, onNote }: { itemId: string; shown: boolean; onNote?: (n: CatalogNote) => void }) {
  const { data, refetch } = useQuery<{ item: { processingSteps: WaitingStep[] } | null }>(WAITS_Q, { id: itemId }, [itemId]);
  const waits = waitsOf(data?.item?.processingSteps ?? []);
  const refresh = useMemo(() => debounced(refetch, 800), [refetch]);
  useCatalogStream((n) => {
    // the head's other question, a move, reads on the same stream
    onNote?.(n);
    if (!n.itemId || n.itemId === itemId || n.type === 'reconnected') refresh();
  });
  useRereadWhileWaiting(waits.length > 0, refetch);
  return shown && waits.length > 0 ? <Facts items={waitFacts(waits)} aria-label={W.waiting} /> : null;
}
