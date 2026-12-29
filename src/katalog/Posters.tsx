// A list of titles as posters (section Movies, series and other): the same
// rows in the same order, each one link to the title's page, with its status
// on the poster only where something is to be seen to.
import { useRef } from 'react';
import { Status } from '@nalet/design-system';
import { Link } from 'react-router-dom';
import type { ListHandOver } from '../lib/apps';
import { useArtwork, useSeen } from '../lib/artwork';
import { statusShown } from './catalogStatus';
import { fmtCount } from './numbers';
import type { TitleRow } from './titles';
import { MISSING_WORDS } from './words';

export function Posters({
  rows,
  label,
  from,
  busy,
  onOpen,
}: {
  rows: readonly TitleRow[];
  label: string;
  /** what the title's page needs to lead back here */
  from: ListHandOver;
  busy: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <ul className="kat__posters" aria-label={label} aria-busy={busy || undefined}>
      {rows.map((r) => (
        <Card key={r.id} row={r} from={from} onOpen={onOpen} />
      ))}
    </ul>
  );
}

function Card({ row, from, onOpen }: { row: TitleRow; from: ListHandOver; onOpen: (id: string) => void }) {
  const status = statusShown(row.catalogStatus, row.type);
  // one mark: a status that is to be seen to, else a series' missing episodes
  const missing = row.gapCount ? { state: 'warning' as const, text: MISSING_WORDS.marked(fmtCount(row.gapCount)) } : null;
  const mark = status.mark ? status : missing;
  // the frame stands, empty, until it comes near the viewport and without a
  // picture
  const frame = useRef<HTMLSpanElement>(null);
  const src = useArtwork(useSeen(frame) ? row.posterUrl : null);
  return (
    <li>
      <Link
        className="kat__card"
        to={`/item/${row.id}`}
        state={from}
        data-title={row.id}
        onClick={() => onOpen(row.id)}
        aria-label={[row.title, row.year, mark?.text].filter(Boolean).join(', ')}
      >
        <span ref={frame} className="kat__card-frame">
          {src && <img src={src} alt="" onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')} />}
          {mark && (
            <span className="kat__card-mark">
              <Status state={mark.state} text={mark.text} />
            </span>
          )}
        </span>
        <span className="kat__card-title">{row.title}</span>
        {row.year != null && <span className="kat__card-year">{row.year}</span>}
      </Link>
    </li>
  );
}
