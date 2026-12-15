import { Facts, Status } from '@nalet/design-system';
import type { Fact } from './compliance';

/** The check's facts; a value with a state is drawn as a status. */
export function CheckFacts({ items }: { items: Fact[] }) {
  return (
    <Facts
      aria-label="the check"
      items={items.map((f) => ({ name: f.name, value: f.state ? <Status state={f.state} text={f.value} /> : f.value }))}
    />
  );
}
