import { useEffect, useMemo, useState } from 'react';
import { Banner, Button, DataTable, Facts, Field, Modal, Select, Spinner, Status, Text, Toolbar } from '@nalet/design-system';
import type { DataTableColumn } from '@nalet/design-system';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { useQuery } from '../lib/useQuery';
import { useGql } from '../lib/gql';
import { useCatalogStream, debounced } from '../lib/stream';
import { BASE_NOSLASH } from '../lib/basepath';
import { Time } from './Time';
import { fmtCount } from './numbers';
import { useRereadCounts } from './KatalogLayout';
import { useOutcome } from './useOutcome';
import { ReadFailed } from './States';
import { EMPTY, RETRIES_UNAVAILABLE, couldnt, retryAnswer } from './words';
import { retryLabel, retryTerm } from './attention';
import {
  attemptsText,
  catalogItemHref,
  failedTitle,
  retryFacts,
  FAILED_POPIN,
  STEPS_POPIN,
  stepLabel,
  stepOptions,
  stepTotal,
  timeoutText,
  type StepCounts,
} from './processing';

interface FailedStep {
  itemId: string;
  itemTitle: string;
  itemType: string;
  seriesTitle: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  step: string;
  failures: number;
  lastError: string | null;
  failedAt: string | null;
  nextRetryAt: string | null;
  // a column's key only: the retry term is drawn from failures and nextRetryAt
  retry?: undefined;
}
interface RetryPolicy {
  available: boolean;
  automatic: boolean;
  reason: string | null;
  maxAttempts: number;
  backoffSeconds: number;
  backoffMaxSeconds: number;
  intervalSeconds: number;
}
interface Overview {
  steps: StepCounts[];
  failed: FailedStep[];
  failedTotal: number;
  retry: RetryPolicy;
}

const LIMIT = 100;

const OVERVIEW_Q = `query Processing($step: String, $limit: Int) {
  processingOverview(step: $step, limit: $limit) {
    steps { step pending inProgress done failed skipped notApplicable retrying stalled timeoutSeconds }
    failed { itemId itemTitle itemType seriesTitle seasonNumber episodeNumber step failures lastError failedAt nextRetryAt }
    failedTotal
    retry { available automatic reason maxAttempts backoffSeconds backoffMaxSeconds intervalSeconds }
  }
}`;
const RETRY_STEP = `mutation($i:ID!,$s:String!){ retryStep(itemId:$i, step:$s){ retried status message } }`;
const RETRY_FAILED = `mutation($s:String){ retryFailed(step:$s){ retried items notSent message } }`;

// A fallback poll only: the catalog stream refreshes the view as the
// pipeline moves.
const POLL_MS = 30_000;

// ProcessingView is what the pipeline holds, step by step, and the steps
// that failed, each with its last error and attempts, retried one at a time
// or all at once.
export function ProcessingView() {
  const gql = useGql();
  const [step, setStep] = useState('');
  const { data, loading, error, refetch } = useQuery<{ processingOverview: Overview }>(
    OVERVIEW_Q,
    { step: step || null, limit: LIMIT },
    [step],
  );
  const outcome = useOutcome();
  // the retry-all dialog's own, so its failure shows inside it
  const allOutcome = useOutcome();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const refresh = useMemo(() => debounced(refetch, 2000), [refetch]);
  useCatalogStream(refresh);
  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
      refetch();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [refetch]);

  const rereadCounts = useRereadCounts();
  const o = data?.processingOverview;
  const canRetry = !!o?.retry.available;

  async function retryOne(f: FailedStep) {
    const key = `${f.itemId}/${f.step}`;
    setBusy(key);
    try {
      await outcome.attempt(couldnt('retry', stepLabel(f.step)), async () => {
        const d = await gql<{ retryStep: { retried: boolean; message: string } }>(RETRY_STEP, { i: f.itemId, s: f.step });
        refetch();
        return retryAnswer(d.retryStep.retried, d.retryStep.message);
      });
      rereadCounts();
    } finally {
      setBusy(null);
    }
  }

  async function retryAll() {
    setBusy('all');
    try {
      // the dialog closes only where every step was sent; else it stays, with the failure in it
      await allOutcome.submit(
        couldnt('retry', 'the failed steps'),
        async () => {
          const d = await gql<{ retryFailed: { retried: number; notSent: number; message: string } }>(RETRY_FAILED, { s: step || null });
          refetch();
          return retryAnswer(d.retryFailed.notSent === 0, d.retryFailed.message);
        },
        () => setConfirmAll(false),
      );
      rereadCounts();
    } finally {
      setBusy(null);
    }
  }

  const num = (n: number) => (n ? fmtCount(n) : <span className="kat__muted">0</span>);
  // the counts of a step: the four a step is mostly read by stay as columns,
  // the others drop under its name as the table narrows (STEPS_POPIN)
  const count = (id: keyof StepCounts, header: string, importance: 'high' | 'medium' | 'low'): DataTableColumn<StepCounts> => ({
    id,
    header,
    align: 'right',
    importance,
    cell: (r) => num(r[id] as number),
  });
  const countCols: DataTableColumn<StepCounts>[] = [
    { id: 'step', header: 'step', importance: 'high', cell: (r) => stepLabel(r.step) },
    count('pending', 'pending', 'high'),
    count('inProgress', 'running', 'high'),
    count('done', 'done', 'high'),
    {
      id: 'failed',
      header: 'failed',
      align: 'right',
      importance: 'high',
      cell: (r) => (r.failed ? <span className="kat__err-num">{fmtCount(r.failed)}</span> : num(0)),
    },
    count('retrying', 'retrying', 'medium'),
    count('stalled', 'stalled', 'medium'),
    count('skipped', 'skipped', 'low'),
    count('notApplicable', 'n/a', 'low'),
    { id: 'timeoutSeconds', header: 'timeout', align: 'right', importance: 'low', cell: (r) => <span className="kat__mono">{timeoutText(r.timeoutSeconds)}</span> },
  ];

  const maxAttempts = o?.retry.maxAttempts;
  // the columns that drop under the row's title as the table narrows: the
  // least needed first (see FAILED_POPIN); the error is in the row's details
  const failedCols: DataTableColumn<FailedStep>[] = [
    {
      id: 'itemTitle',
      header: 'title',
      importance: 'high',
      cell: (r) => (
        <a className="kat__rowlink kat__break" href={catalogItemHref(BASE_NOSLASH, r.itemId)}>
          {failedTitle(r)}
        </a>
      ),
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
      cell: (r) => (
        <Button
          variant="ghost"
          size="sm"
          aria-label={retryLabel(r)}
          leading={<RotateCcw size={13} />}
          disabled={!canRetry}
          loading={busy === `${r.itemId}/${r.step}`}
          onClick={() => void retryOne(r)}
        >
          retry
        </Button>
      ),
    },
  ];

  const total = o?.failedTotal ?? 0;
  const of = step ? ` ${stepLabel(step)}` : '';

  return (
    <div className="kat__view">
      <Toolbar
        label="processing"
        actions={[
          {
            id: 'retry-all',
            label: 'retry all failed',
            icon: <RotateCcw size={15} />,
            emphasized: true,
            disabled: !canRetry || total === 0,
            loading: busy === 'all',
            onSelect: () => {
              allOutcome.clear();
              setConfirmAll(true);
            },
          },
          { id: 'refresh', label: 'refresh', icon: <RefreshCw size={14} />, onSelect: refetch },
        ]}
      >
        <Field label="step">
          <Select value={step} onChange={(e) => setStep(e.target.value)} options={stepOptions()} />
        </Field>
      </Toolbar>
      {o &&
        (o.retry.available ? (
          <Facts items={retryFacts(o.retry)} aria-label="retry policy" className="kat__facts-row kat__policy" />
        ) : (
          <Banner state="warning" details={o.retry.reason || undefined}>
            {RETRIES_UNAVAILABLE}
          </Banner>
        ))}
      {outcome.banner}
      {error && <ReadFailed error={error} onRetry={refetch} />}

      {loading && !o ? (
        <div className="kat__state">
          <Spinner /> <Text variant="muted">loading processing…</Text>
        </div>
      ) : o ? (
        <>
          <DataTable
            columns={countCols}
            rows={o.steps.filter((c) => c.step === step || stepTotal(c) > 0)}
            rowKey={(r) => r.step}
            aria-label="steps"
            popinBelow={STEPS_POPIN}
            stickyHeader={false}
            dense
            empty={<Text variant="muted">{EMPTY.steps}</Text>}
          />
          <div className="kat__section">
            <h3 className="kat__h3">
              failed steps <span className="kat__count">{fmtCount(total)}</span>
            </h3>
            {total > o.failed.length && (
              <Facts items={[{ name: 'shown', value: `${fmtCount(o.failed.length)} of ${fmtCount(total)}` }]} aria-label="shown" />
            )}
          </div>
          <DataTable
            columns={failedCols}
            rows={o.failed}
            rowKey={(r) => `${r.itemId}/${r.step}`}
            aria-label="failed steps"
            popinBelow={FAILED_POPIN}
            rowDetails={
              o.failed.length > 0
                ? (r) => <Facts items={[{ name: 'last error', value: r.lastError ? <span className="kat__err kat__break">{r.lastError}</span> : null }]} aria-label="details" />
                : undefined
            }
            dense
            empty={<Text variant="muted">{EMPTY.failed}</Text>}
          />
        </>
      ) : null}

      {confirmAll && (
        <Modal
          open
          onClose={() => setConfirmAll(false)}
          title="retry all failed"
          footer={
            <>
              <Button variant="ghost" size="sm" onClick={() => setConfirmAll(false)}>
                cancel
              </Button>
              <Button size="sm" leading={<RotateCcw size={13} />} loading={busy === 'all'} onClick={() => void retryAll()}>
                retry {fmtCount(total)}
              </Button>
            </>
          }
        >
          <div className="kat__form">
            {allOutcome.banner}
            <Text variant="muted">
              sends the {fmtCount(total)} failed{of.toLowerCase()} {total === 1 ? 'step' : 'steps'} to their workers again. each
              starts a fresh run of attempts; a step a worker is still running is left alone.
            </Text>
          </div>
        </Modal>
      )}
    </div>
  );
}
