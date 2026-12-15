import type { Fact } from './compliance';

// Facts draws what the console knows of one thing as the console draws every
// name and its value: a definition list, the name, then its value, one fact
// to a row.
export function Facts({ facts, className = '', label }: { facts: readonly Fact[]; className?: string; label?: string }) {
  return (
    <dl className={`kat__kv kat__facts ${className}`.trim()} aria-label={label}>
      {facts.map((f) => (
        <FactRow key={f.name} fact={f} />
      ))}
    </dl>
  );
}

function FactRow({ fact }: { fact: Fact }) {
  return (
    <>
      <dt>{fact.name}</dt>
      <dd className="kat__num">{fact.value}</dd>
    </>
  );
}
