import { useLayoutEffect, useState } from 'react';
import { narrowerThan } from '../katalog/tables';

/** A ref for a box, and whether that box is narrower than rem root font
 *  sizes. The box is watched: it says so again when its width, or the height
 *  its text gives it, changes. */
export function useNarrow(rem: number): [(box: HTMLElement | null) => void, boolean] {
  const [box, setBox] = useState<HTMLElement | null>(null);
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    if (!box || typeof ResizeObserver === 'undefined') return;
    const measure = () => setNarrow(narrowerThan(box.clientWidth, parseFloat(getComputedStyle(document.documentElement).fontSize), rem));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, [box, rem]);
  return [setBox, narrow];
}
