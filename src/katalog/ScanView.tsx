import { useState } from 'react';
import { DataTable, DateCell, EmptyState, NumberCell, Status, Toolbar } from '@nalet/design-system';
import type { DataTableColumn } from '@nalet/design-system';
import { SCANS_POPIN } from './tables';
import { RefreshCw, ScanLine } from 'lucide-react';
import { useQuery } from '../lib/useQuery';
import { useGql } from '../lib/gql';
import { statusState } from './status';
import { scanStatusText } from './processing';
import { useOutcome } from './useOutcome';
import { CouldntLoad, Loading, ReadFailed } from './States';
import { TOASTS, couldnt } from './words';

interface ScanJob {
  id: string;
  source: string;
  status: string;
  startedAt: string | null;
  finishedAt: string | null;
  filesSeen: number | null;
  itemsInserted: number | null;
  itemsUpdated: number | null;
}

const JOBS_Q = `{ scanJobs(limit: 25) {
  id source status startedAt finishedAt filesSeen itemsInserted itemsUpdated
} }`;

export function ScanView() {
  const gql = useGql();
  const { data, loading, error, refetch } = useQuery<{ scanJobs: ScanJob[] }>(JOBS_Q);
  const [busy, setBusy] = useState(false);
  const outcome = useOutcome();

  async function trigger() {
    setBusy(true);
    try {
      const ok = await outcome.attempt(couldnt('start', 'the scan'), async () => {
        await gql<{ triggerScan: { id: string; status: string } }>(`mutation { triggerScan(source: "nfs") { id status } }`);
        return { done: true, text: TOASTS.scanStarted };
      });
      if (ok) refetch();
    } finally {
      setBusy(false);
    }
  }

  // inserted and updated, then files, drop under the source as the table narrows (SCANS_POPIN)
  const cols: DataTableColumn<ScanJob>[] = [
    { id: 'source', header: 'source', importance: 'high', cell: (r) => <span className="kat__mono kat__break">{r.source}</span> },
    { id: 'status', header: 'status', importance: 'high', cell: (r) => <Status state={statusState(r.status)} text={scanStatusText(r.status)} /> },
    { id: 'startedAt', header: 'started', importance: 'high', cell: (r) => <DateCell value={r.startedAt} /> },
    { id: 'filesSeen', header: 'files', align: 'right', importance: 'medium', cell: (r) => <NumberCell value={r.filesSeen} /> },
    { id: 'itemsInserted', header: 'inserted', align: 'right', importance: 'low', cell: (r) => <NumberCell value={r.itemsInserted} /> },
    { id: 'itemsUpdated', header: 'updated', align: 'right', importance: 'low', cell: (r) => <NumberCell value={r.itemsUpdated} /> },
  ];

  return (
    <div className="kat__view">
      <Toolbar
        label="scans"
        actions={[
          { id: 'scan', label: 'trigger scan', icon: <ScanLine size={15} />, emphasized: true, loading: busy, onSelect: () => void trigger() },
          { id: 'refresh', label: 'refresh', icon: <RefreshCw size={14} />, onSelect: refetch },
        ]}
      />
      {outcome.banner}
      {error && data && <ReadFailed what="the scans" error={error} onRetry={refetch} />}
      {error && !data ? (
        <CouldntLoad what="the scans" error={error} onRetry={refetch} />
      ) : loading && !data ? (
        <Loading what="Loading the scans" />
      ) : (
        <DataTable
          columns={cols}
          rows={data?.scanJobs ?? []}
          rowKey={(r) => r.id}
          aria-label="scans"
          popinBelow={SCANS_POPIN}
          dense
          empty={
            <EmptyState
              illustration="empty"
              size="sm"
              headingLevel={3}
              title="no scans yet"
            />
          }
        />
      )}
    </div>
  );
}
