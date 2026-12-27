// A view's list read a page at a time (PagedList) as React holds it: another
// question reads from the top, a catalog event reads the rows shown again,
// and the focus goes back where a button that read was.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { debounced, useCatalogStream } from '../lib/stream';
import { hidden, useBackToFront } from '../lib/visible';
import { PagedList, type Paged, type ReadPage } from './paged';

export function usePagedList<R, V>({
  idOf,
  refused,
  reread,
  vars,
  ready,
  reader,
  wait,
  links,
  live = true,
  kept,
}: {
  idOf: (row: R) => string;
  /** the server won't take the cursor, so the list is read from the top */
  refused?: (e: unknown) => boolean;
  /** what is read with the rows: called as each re-read starts */
  reread?: () => void;
  /** the question: its filters and order */
  vars: V;
  /** false while the question can't be asked yet */
  ready: boolean;
  reader: ReadPage<R>;
  /** how long another question waits, as while words are typed */
  wait?: (before: V) => number;
  /** what the focus goes to in the table, one a row */
  links: string;
  /** false: a catalog event reads nothing, where a read is costly */
  live?: boolean;
  /** a list come back to: its question and the rows shown of it */
  kept?: (Pick<Paged<R>, 'rows' | 'total' | 'all' | 'next'> & { key: string }) | null;
}) {
  const key = JSON.stringify(vars);
  // the latest reread: the list keeps the functions it was made with
  const rereadRef = useRef(reread);
  rereadRef.current = reread;
  const [list] = useState(() => new PagedList<R>(idOf, refused, () => rereadRef.current?.()));
  const paged = useSyncExternalStore(list.subscribe, list.snapshot, list.snapshot);

  // another question reads from the top
  const shown = useRef<{ key: string; vars: V } | null>(null);
  // come back to the same question: its rows stand before the first paint
  useLayoutEffect(() => {
    if (shown.current || !kept || kept.key !== key || !ready) return;
    shown.current = { key, vars };
    list.restore(key, reader, kept);
    // once, as the view opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);
  useEffect(() => {
    // asked already: a letter typed and taken back keeps the rows
    if (!ready || shown.current?.key === key) return;
    const before = shown.current;
    const t = setTimeout(
      () => {
        shown.current = { key, vars };
        list.show(key, reader);
      },
      before && wait ? wait(before.vars) : 0,
    );
    return () => clearTimeout(t);
    // the key says what is asked
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready, list]);
  useEffect(
    () => () => {
      list.stop();
      shown.current = null;
    },
    [list],
  );

  // Live refresh: the rows shown are read again, and what is read with them,
  // so new and updated rows appear without a reload (debounced: one read per
  // pipeline burst). With no list read yet, only what is read with them. A
  // window out of sight reads nothing, and once when it is back.
  const again = () => (shown.current ? list.refresh() : rereadRef.current?.());
  const refresh = useMemo(
    () =>
      debounced(() => {
        if (!hidden()) again();
      }, 1200),
    // again reads only refs and the list
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list],
  );
  useCatalogStream(() => {
    if (live) refresh();
  });
  useBackToFront(again);

  // A button that reads loses the focus: "show more" is disabled while its
  // page is read, and "try again" goes. The focus goes back to "show more",
  // or once every row is there to the first row that came; after a failure to
  // "try again", and after its success to the first new row.
  const more = useRef<HTMLButtonElement>(null);
  const retryMore = useRef<HTMLButtonElement>(null);
  const retryRead = useRef<HTMLButtonElement>(null);
  const table = useRef<HTMLDivElement | null>(null);
  // the button pressed, and the first row its read brings
  const pressed = useRef<{ what: 'more' | 'again'; from: number } | null>(null);
  // A read that comes by itself takes a failure's banner and its try again
  // away: a focus that stood there goes on as after a press. The list says so
  // before the button is gone.
  useEffect(
    () =>
      list.subscribe(() => {
        const s = list.snapshot();
        const at = document.activeElement;
        if (pressed.current || !at) return;
        if (!s.error && at === retryRead.current) pressed.current = { what: 'again', from: 0 };
        else if (!s.moreError && at === retryMore.current) pressed.current = { what: 'more', from: Math.max(0, s.rows.length - 1) };
      }),
    [list],
  );
  useEffect(() => {
    const p = pressed.current;
    if (!p || paged.moreAsked || paged.reading === 'more' || paged.reading === 'first' || (p.what === 'again' && paged.reading)) return;
    pressed.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const row = table.current?.querySelectorAll<HTMLElement>(links)[p.from];
    const to = paged.moreError ? retryMore.current : paged.error ? retryRead.current : p.what === 'more' ? (more.current ?? row) : row;
    to?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paged.moreAsked, paged.reading, paged.moreError, paged.error]);

  return {
    list,
    paged,
    /** whether the rows are of the question asked now */
    current: paged.of === key,
    key,
    more,
    retryMore,
    retryRead,
    table,
    /** "show more", and its try again */
    showMore: (what: 'more' | 'again') => {
      pressed.current = { what, from: paged.rows.length };
      list.more();
    },
    /** the try again of a read from the top */
    readAgain: (read: () => void) => {
      pressed.current = { what: 'again', from: 0 };
      read();
    },
  };
}
