import { useEffect, useMemo, useState } from 'react';
import { DataTable, Facts, Text, Spinner, Status, Tabs, Toolbar } from '@nalet/design-system';
import type { DataTableColumn } from '@nalet/design-system';
import { RefreshCw } from 'lucide-react';
import { useQuery } from '../lib/useQuery';
import { useCatalogStream, debounced } from '../lib/stream';
import { statusState } from './status';
import { fmtCount } from './numbers';
import { Time } from './Time';
import { ReadFailed } from './States';
import { EMPTY } from './words';
import { durationText, stepLabel, stepStatusText } from './processing';

interface ActivityEvent {
  id: string;
  itemId: string;
  itemTitle: string;
  itemType: string;
  step: string;
  status: string;
  attempts: number | null;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  updatedAt: string | null;
}

const FEED_Q = `{ activity(limit: 100) {
  id itemId itemTitle itemType step status attempts error startedAt finishedAt updatedAt
} }`;

// Refresh cadence for the live feed. The pipeline is a DB state machine advanced
// by polling workers, so a few seconds is plenty to watch steps flip.
// Fallback poll only — the primary trigger is the live catalog stream (SSE).
const POLL_MS = 30_000;

// the table widths (px) at and below which its columns drop under the row's
// title, by view, measured in the harness with the widest title the mock
// holds, as the failed steps' are (FAILED_POPIN): the friendly view needs
// 431 px with every column drawn; the technical one 564, and 499 without its
// type; its step, tries and when drop under the title with the medium ones
const ACTIVITY_POPIN = { friendly: { medium: 432 }, technical: { low: 565, medium: 500 } } as const;

export function ActivityView() {
  const { data, loading, error, refetch } = useQuery<{ activity: ActivityEvent[] }>(FEED_Q);
  const [view, setView] = useState<'friendly' | 'technical'>('friendly');

  // Live tail: the catalog stream pushes pipeline events the moment they happen
  // (debounced — a burst collapses into one refetch); a slow poll remains as a
  // safety net for missed events while disconnected.
  const refresh = useMemo(() => debounced(refetch, 800), [refetch]);
  useCatalogStream(refresh);
  useEffect(() => {
    const t = setInterval(refetch, POLL_MS);
    return () => clearInterval(t);
  }, [refetch]);

  const rows = data?.activity ?? [];

  // an event's columns, by the view: the friendly one names the step, the
  // technical one gives its key, its type and its tries; an error is in the
  // row's details
  const title: DataTableColumn<ActivityEvent> = {
    id: 'itemTitle',
    header: 'title',
    importance: 'high',
    cell: (r) => (r.itemTitle ? <span className="kat__break">{r.itemTitle}</span> : <span className="kat__muted">(untitled)</span>),
  };
  const when: DataTableColumn<ActivityEvent> = { id: 'updatedAt', header: 'when', importance: 'medium', cell: (r) => <Time iso={r.updatedAt} /> };
  const status: DataTableColumn<ActivityEvent> = {
    id: 'status',
    header: 'status',
    importance: 'high',
    cell: (r) => <Status state={statusState(r.status)} text={stepStatusText(r.status)} />,
  };
  const cols: DataTableColumn<ActivityEvent>[] =
    view === 'technical'
      ? [
          title,
          { id: 'itemType', header: 'type', importance: 'low', cell: (r) => r.itemType },
          { id: 'step', header: 'step', importance: 'medium', cell: (r) => <span className="kat__mono">{r.step}</span> },
          status,
          { id: 'attempts', header: 'tries', align: 'right', importance: 'medium', cell: (r) => fmtCount(r.attempts ?? 0) },
          when,
        ]
      : [title, { id: 'step', header: 'step', importance: 'high', cell: (r) => stepLabel(r.step) }, when, status];

  return (
    <div className="kat__view">
      <div className="kat__tabs">
        <Tabs
          items={[
            { value: 'friendly', label: 'friendly' },
            { value: 'technical', label: 'technical' },
          ]}
          value={view}
          onChange={(v) => setView(v as 'friendly' | 'technical')}
        />
      </div>
      <Toolbar label="activity" actions={[{ id: 'refresh', label: 'refresh', icon: <RefreshCw size={14} />, onSelect: refetch }]}>
        <Status state="information" text="live" />
        <Facts className="kat__facts-row" items={[{ name: 'refresh every', value: durationText(POLL_MS / 1000) }]} aria-label="refresh" />
      </Toolbar>

      {error && <ReadFailed what="the activity" error={error} onRetry={refetch} />}

      {loading && !data ? (
        <div className="kat__state">
          <Spinner /> <Text variant="muted">loading activity…</Text>
        </div>
      ) : (
        <DataTable
          columns={cols}
          rows={rows}
          rowKey={(r) => r.id}
          aria-label="activity"
          popinBelow={ACTIVITY_POPIN[view]}
          rowDetails={
            rows.some((r) => r.error)
              ? (r) => <Facts items={[{ name: 'error', value: r.error ? <span className="kat__err kat__break">{r.error}</span> : null }]} aria-label="details" />
              : undefined
          }
          hasRowDetails={(r) => !!r.error}
          dense
          empty={<Text variant="muted">{EMPTY.activity}</Text>}
        />
      )}
    </div>
  );
}
