// A window out of sight reads nothing again: what reads by itself, on a timer
// or on the catalog's stream, waits, and reads once when the window is back.
import { useEffect, useRef } from 'react';

/** Whether the window is out of sight. */
export const hidden = () => document.visibilityState === 'hidden';

/** Calls read when the window comes back to the front. */
export function useBackToFront(read: () => void) {
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    const back = () => {
      if (!hidden()) latest.current();
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
}
