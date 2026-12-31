import { useId } from 'react';
import { Button, Facts } from '@nalet/design-system';
import { Search } from 'lucide-react';
import { useArtwork } from '../lib/artwork';
import { BASE_NOSLASH } from '../lib/basepath';
import { CHECKS_STEP, checkLines, checkName, type CheckRow } from './checks';
import { catalogItemHref } from './processing';
import { CHECK_WORDS as W, MATCH_WORDS } from './words';

// The rows of matches to check: the title's poster, its name, which leads to
// its page, what speaks against the match, a line each, and match by hand,
// which opens that dialog over the list.

export function MatchChecks({
  rows,
  total,
  busy,
  round,
  onMatch,
  onMore,
}: {
  rows: CheckRow[];
  total: number;
  busy: boolean;
  // the pictures are loaded anew at each
  round: number;
  onMatch: (row: CheckRow, index: number) => void;
  onMore: () => void;
}) {
  return (
    <>
      <ul className="kat__checks" aria-label={W.heading}>
        {rows.map((row, index) => (
          <Row key={row.item.id} row={row} round={round} onMatch={() => onMatch(row, index)} />
        ))}
      </ul>
      {rows.length < total && (
        <Button variant="ghost" size="sm" className="kat__more-link kat__checks-more" loading={busy} onClick={onMore}>
          {W.showMore(CHECKS_STEP)}
        </Button>
      )}
    </>
  );
}

function Row({ row, round, onMatch }: { row: CheckRow; round: number; onMatch: () => void }) {
  const name = checkName(row.item);
  const named = useId();
  // an episode shows its frame or still, anything else its poster
  const poster = useArtwork((row.item.type === 'episode' ? row.item.backdropUrl : row.item.posterUrl) ?? null, round);
  const lines = checkLines(row).map(({ name: line, value, against }) => ({
    name: line,
    value: against ? (
      <>
        {value} · <span className="kat__muted">{against.name}</span> {against.value}
      </>
    ) : (
      value
    ),
  }));
  return (
    <li className="kat__check">
      <span className="kat__check-pic">{poster && <img src={poster} alt="" />}</span>
      <a className="nc-link kat__check-name kat__break" id={named} href={catalogItemHref(BASE_NOSLASH, row.item.id)}>
        {name}
      </a>
      <div className="kat__check-lines">{lines.length > 0 && <Facts items={lines} aria-label={`${W.heading}, ${name}`} />}</div>
      <Button size="sm" className="kat__check-go" leading={<Search size={14} />} aria-describedby={named} onClick={onMatch}>
        {MATCH_WORDS.matchByHand}
      </Button>
    </li>
  );
}
