// Pure helpers for the filters of the catalog's lists: no React, no DOM, so `npm test` runs
// them under node as they are.

/** The has-original filter: every item, those with an original on disk,
 *  those with none. */
export const HAS_ORIGINAL_OPTIONS: { label: string; value: string }[] = [
  { label: 'all', value: '' },
  { label: 'yes', value: 'yes' },
  { label: 'no', value: 'no' },
];

/** What a choice of the has-original filter asks katalog-manager: null keeps
 *  every item. */
export function hasOriginalVar(choice: string): boolean | null {
  if (choice === 'yes') return true;
  if (choice === 'no') return false;
  return null;
}

/** The year filter: any, then every year a title may have, the newest first.
 *  A year the address asks for beyond these is offered too, so the filter
 *  shows what the list is asked for. */
export function yearOptions(chosen: string, now = new Date()): { label: string; value: string }[] {
  const years: string[] = [];
  for (let y = now.getFullYear() + 1; y >= 1888; y--) years.push(String(y));
  if (chosen && !years.includes(chosen)) years.push(chosen);
  return [{ label: 'any', value: '' }, ...years.map((y) => ({ label: y, value: y }))];
}
