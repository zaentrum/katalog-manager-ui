// A read that is asked for again and again: one is out at a time, it fails past
// a limit, and its answer is taken however slow it was up to then. No React, so
// `npm test` runs it under node as it is.
import { limited } from './outcome.ts';

/** How long a read may wait for its answer: after it the read has failed. */
export const READ_LIMIT_MS = 30_000;

export interface Steady {
  /** something changed: reads now, or once the read that is out has ended */
  read(): void;
  /** the time has come round: reads only while none is out */
  tick(): void;
  /** the view went: calls off the read that is out, and takes no answer */
  stop(): void;
}

export function steady<T>(
  fetch: (signal: AbortSignal) => Promise<T>,
  on: { data: (d: T) => void; error: (message: string) => void },
  ms: number = READ_LIMIT_MS,
): Steady {
  let out: AbortController | null = null;
  let again = false;
  let over = false;
  function begin() {
    const call = new AbortController();
    out = call;
    again = false;
    limited(() => fetch(call.signal), ms)
      .then(
        (d) => {
          if (!over) on.data(d);
        },
        (e: unknown) => {
          // past the limit the request is still out: it is called off
          call.abort();
          if (!over) on.error(e instanceof Error ? e.message : String(e));
        },
      )
      .finally(() => {
        out = null;
        if (again && !over) begin();
      });
  }
  return {
    read() {
      if (out) again = true;
      else begin();
    },
    tick() {
      if (!out) begin();
    },
    stop() {
      over = true;
      out?.abort();
    },
  };
}
