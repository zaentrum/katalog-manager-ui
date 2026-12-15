import { tabParts, type CountedTab } from './tabs';

/** A tab that lists rows: its name, and the count of its rows beside it as
 *  one more element (through fmtCount); nothing while the rows are not read
 *  yet. */
export function TabLabel({ tab, rows }: { tab: CountedTab; rows: readonly unknown[] | null | undefined }) {
  const p = tabParts(tab, rows?.length);
  return (
    <span className="kat__tablabel">
      {p.name}
      {p.count != null && <span className="kat__tabcount">{p.count}</span>}
    </span>
  );
}
