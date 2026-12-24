import { useEffect, useRef } from 'react';
import { hidden, useBackToFront } from '../lib/visible';

/** How often a title that waits is read again: a wait that ends may say
 *  nothing on the catalog's stream. */
export const WAIT_REREAD_MS = 10_000;

/** Reads again while something waits, and when the window comes back; a
 *  window out of sight reads nothing. */
export function useRereadWhileWaiting(waiting: boolean, read: () => void) {
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => {
      if (!hidden()) latest.current();
    }, WAIT_REREAD_MS);
    return () => clearInterval(t);
  }, [waiting]);
  useBackToFront(read);
}
