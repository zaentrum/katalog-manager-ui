import { tabParts, type CountedTab } from './tabs';

/** A tab that lists rows: its name, and the count of its rows beside it as
 *  one more element (through fmtCount); nothing while the rows are not read
 *  yet. A tab that reads its rows only when it opens takes the server's count
 *  instead: nothing where the server gives none. */
export function TabLabel({ tab, rows, count }: { tab: CountedTab; rows?: readonly unknown[] | null; count?: number | null }) {
  const p = tabParts(tab, rows ? rows.length : count);
  return (
    <span className="kat__tablabel">
      {p.name}
      {p.count != null && <span className="kat__tabcount">{p.count}</span>}
    </span>
  );
}
