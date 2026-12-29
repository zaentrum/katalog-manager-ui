// A list's place, kept for the way back from a title: how far the view was
// scrolled, which row was opened and the rows shown of it (section Lists).
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { PagedList } from './paged';
import { keepPlace, type Place, type PlaceKey } from './listPlace';

export function useListPlace<R>(
  view: PlaceKey,
  list: PagedList<R>,
  /** the view's own box, inside the app's content */
  root: RefObject<HTMLDivElement | null>,
  /** where the admin was, where this is a list come back to */
  back: Place<R> | null,
  /** the view says at its top what happened, so it starts there */
  atTop: boolean,
): (id: string) => void {
  const [top] = useState(() => atTop);
  const scrolled = useRef(top ? 0 : (back?.scroll ?? 0));
  const opened = useRef<string | null>(null);
  useLayoutEffect(() => {
    // the app's content scrolls by itself, not the page
    const content = root.current?.closest<HTMLElement>('.nc-applayout__content');
    if (!content) return;
    const note = () => {
      scrolled.current = content.scrollTop;
    };
    content.addEventListener('scroll', note, { passive: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (back) {
      // after the layout's own scroll to the top, where its view changed
      timer = setTimeout(() => {
        content.scrollTop = scrolled.current;
        const link = !top && back.opened ? root.current?.querySelector<HTMLElement>(`a[data-title="${CSS.escape(back.opened)}"]`) : null;
        link?.focus({ preventScroll: true });
      }, 0);
    }
    return () => {
      clearTimeout(timer);
      content.removeEventListener('scroll', note);
      const s = list.snapshot();
      if (s.read && s.of !== null) {
        keepPlace<R>(view, { key: s.of, rows: s.rows, total: s.total, all: s.all, next: s.next, scroll: scrolled.current, opened: opened.current });
      }
    };
    // the view's own, for as long as it is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (id) => {
    opened.current = id;
  };
}
