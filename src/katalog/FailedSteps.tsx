import { ActionMenu, DataTable, Facts, Status } from '@nalet/design-system';
import type { DataTableColumn } from '@nalet/design-system';
import { RotateCcw } from 'lucide-react';
import { BASE_NOSLASH } from '../lib/basepath';
import { Time } from './Time';
import { failedRowName, retryTerm } from './attention';
import { FAILED_POPIN, attemptsText, catalogItemHref, failedName, stepLabel } from './processing';
import { EMPTY, actionsFor } from './words';
import { Nothing } from './States';

export interface FailedStep {
  itemId: string;
  itemTitle: string;
  itemType: string;
  seriesTitle: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  // a movie's release year, the series' first air year otherwise; absent from
  // a katalog-manager that does not say it
  year?: number | null;
  step: string;
  failures: number;
  lastError: string | null;
  failedAt: string | null;
  nextRetryAt: string | null;
  // a column's key only: the retry term is drawn from failures and nextRetryAt
  retry?: undefined;
}

// FailedStepsTable is the failed steps of processing and of needs attention,
// one table: the title, step and the retry stay as columns, the others drop
// under the row's title as the table narrows (FAILED_POPIN), and the last
// error is in the row's details.
export function FailedStepsTable({
  rows,
  maxAttempts,
  now,
  canRetry,
  busyKey,
  onRetry,
}: {
  rows: readonly FailedStep[];
  maxAttempts: number | undefined;
  now: number;
  canRetry: boolean;
  // the row being retried: its itemId/step
  busyKey: string | null;
  onRetry: (f: FailedStep) => void;
}) {
  const cols: DataTableColumn<FailedStep>[] = [
    {
      id: 'itemTitle',
      header: 'title',
      importance: 'high',
      cell: (r) => {
        const n = failedName(r);
        return (
          <div className="kat__namecell">
            <a className="kat__break" href={catalogItemHref(BASE_NOSLASH, r.itemId)}>
              {n.title}
            </a>
            {n.series && <span className="kat__place kat__break">{n.series}</span>}
            {n.place && <span className="kat__place">{n.place}</span>}
            {n.year && <span className="kat__place">{n.year}</span>}
          </div>
        );
      },
    },
    { id: 'step', header: 'step', importance: 'high', cell: (r) => stepLabel(r.step) },
    {
      id: 'failures',
      header: 'attempts',
      align: 'right',
      importance: 'medium',
      cell: (r) => <span className="kat__mono">{attemptsText(r.failures, maxAttempts)}</span>,
    },
    { id: 'failedAt', header: 'failed', importance: 'medium', cell: (r) => <Time iso={r.failedAt} /> },
    // a column of its own, drawn from the step's failures and next try: no field of the row
    { id: 'retry', header: 'retry', importance: 'low', cell: (r) => <Status {...retryTerm(r, maxAttempts, now)} /> },
    { id: 'nextRetryAt', header: 'next try', importance: 'low', cell: (r) => <Time iso={r.nextRetryAt} /> },
    {
      id: 'action',
      header: '',
      align: 'right',
      importance: 'high',
      // the row's actions in its menu, the design system's action menu
      cell: (r) => (
        <ActionMenu
          size="sm"
          label={actionsFor(failedRowName(r))}
          disabled={!canRetry}
          loading={busyKey === `${r.itemId}/${r.step}`}
          items={[{ id: 'retry', label: 'retry', icon: <RotateCcw size={13} />, onSelect: () => onRetry(r) }]}
        />
      ),
    },
  ];
  return (
    <DataTable
      columns={cols}
      rows={rows}
      rowKey={(r) => `${r.itemId}/${r.step}`}
      aria-label="failed steps"
      popinBelow={FAILED_POPIN}
      className="kat__fit"
      rowDetails={
        rows.length > 0
          ? (r) => <Facts items={[{ name: 'last error', value: r.lastError ? <span className="kat__err kat__break">{r.lastError}</span> : null }]} aria-label="details" />
          : undefined
      }
      dense
      empty={<Nothing title={EMPTY.failed} headingLevel={4} />}
    />
  );
}
