import { useState } from 'react';
import { EmptyState, Status, Table, Toolbar } from '@nalet/design-system';
import type { TableColumn } from '@nalet/design-system';
import { RefreshCw, ScanLine } from 'lucide-react';
import { useQuery } from '../lib/useQuery';
import { useGql } from '../lib/gql';
import { statusState, fmtTime } from './status';
import { fmtCount } from './numbers';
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

  const cols: TableColumn<ScanJob>[] = [
    { key: 'source', header: 'source', render: (r) => <span className="kat__mono">{r.source}</span> },
    { key: 'status', header: 'status', render: (r) => <Status state={statusState(r.status)} text={r.status} /> },
    { key: 'startedAt', header: 'started', render: (r) => fmtTime(r.startedAt) },
    { key: 'filesSeen', header: 'files', align: 'right', render: (r) => fmtCount(r.filesSeen ?? 0) },
    { key: 'itemsInserted', header: 'inserted', align: 'right', render: (r) => fmtCount(r.itemsInserted ?? 0) },
    { key: 'itemsUpdated', header: 'updated', align: 'right', render: (r) => fmtCount(r.itemsUpdated ?? 0) },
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
        <Table
          columns={cols}
          rows={data?.scanJobs ?? []}
          rowKey={(r) => r.id}
          dense
          empty={
            <EmptyState
              illustration="empty"
              size="sm"
              headingLevel={3}
              title="no scans yet"
              description="A scan reads a library’s folders for new, changed and missing files."
            />
          }
        />
      )}
    </div>
  );
}
