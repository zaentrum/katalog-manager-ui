import { useCallback, useEffect, useMemo, useState } from 'react';
import { Banner, Button, DataTable, Facts, FilterBar, Modal, NumberCell, Spinner, Text, Toolbar } from '@nalet/design-system';
import type { DataTableColumn } from '@nalet/design-system';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { useQuery } from '../lib/useQuery';
import { useGql } from '../lib/gql';
import { useCatalogStream, debounced } from '../lib/stream';
import { hidden, useBackToFront } from '../lib/visible';
import { fmtCount } from './numbers';
import { useRereadCounts } from './KatalogLayout';
import { useDialog, useOutcome } from './useOutcome';
import { Nothing, ReadFailed } from './States';
import { FailedStepsTable, type FailedStep } from './FailedSteps';
import { EMPTY, RETRIES_UNAVAILABLE, couldnt, retryAnswer } from './words';
import {
  retryAllAnswer,
  retryAllDialogFacts,
  retryFacts,
  STEPS_POPIN,
  stepLabel,
  stepOptions,
  stepTotal,
  timeoutText,
  withoutYear,
  type StepCounts,
} from './processing';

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
    failed { itemId itemTitle itemType seriesTitle seasonNumber episodeNumber year step failures lastError failedAt nextRetryAt }
    failedTotal
    retry { available automatic reason maxAttempts backoffSeconds backoffMaxSeconds intervalSeconds }
  }
}`;
// as a katalog-manager whose failed steps have no year takes it
const OVERVIEW_Q_YEARLESS = OVERVIEW_Q.replace(' year ', ' ');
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
  // A katalog-manager older than the year refuses a read that asks for it:
  // from then on the failed steps are read without it.
  const [yearless, setYearless] = useState(false);
  const { data, loading, error, refetch } = useQuery<{ processingOverview: Overview }>(
    yearless ? OVERVIEW_Q_YEARLESS : OVERVIEW_Q,
    { step: step || null, limit: LIMIT },
    [step],
  );
  // the refusal is no error to show
  const refused = withoutYear(error);
  useEffect(() => {
    if (refused) setYearless(true);
  }, [refused]);
  const outcome = useOutcome();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  // the retry-all dialog's send, owned by the view
  const all = useDialog(confirmAll, outcome.sink, 'retry all', () => {
    setConfirmAll(false);
    refetch();
    rereadCounts();
  });
  const [now, setNow] = useState(() => Date.now());

  // a window out of sight reads nothing again, and once when it is back
  const again = useCallback(() => {
    setNow(Date.now());
    refetch();
  }, [refetch]);
  const refresh = useMemo(
    () =>
      debounced(() => {
        if (!hidden()) refetch();
      }, 2000),
    [refetch],
  );
  useCatalogStream(refresh);
  useBackToFront(again);
  useEffect(() => {
    const t = setInterval(() => {
      if (!hidden()) again();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [again]);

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

  // the one mechanism of every dialog: none sent is the failure (in the dialog
  // while it is open, the page's banner once it was left), some sent the page's
  // warning with the counts and the server's reason, all sent a toast
  async function retryAll() {
    await all.send(
      couldnt('retry', 'the failed steps'),
      async () => {
        const d = await gql<{ retryFailed: { retried: number; notSent: number; message: string } }>(RETRY_FAILED, { s: step || null });
        refetch();
        return retryAllAnswer(d.retryFailed);
      },
      () => setConfirmAll(false),
    );
    rereadCounts();
  }

  const num = (n: number) => <NumberCell value={n} />;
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
      // a failure is drawn in the warning colour; a zero is a count like any other
      cell: (r) => <NumberCell value={r.failed} className={r.failed ? 'kat__err-num' : undefined} />,
    },
    count('retrying', 'retrying', 'medium'),
    count('stalled', 'stalled', 'medium'),
    count('skipped', 'skipped', 'low'),
    count('notApplicable', 'n/a', 'low'),
    { id: 'timeoutSeconds', header: 'timeout', align: 'right', importance: 'low', cell: (r) => <span className="kat__mono">{timeoutText(r.timeoutSeconds)}</span> },
  ];

  const total = o?.failedTotal ?? 0;
  const shownSteps = o?.steps.filter((c) => c.step === step || stepTotal(c) > 0) ?? [];

  return (
    <div className="kat__view">
      {/* the step is a filter of the view, and of "retry all failed" */}
      <FilterBar
        filters={[{ type: 'select', id: 'step', label: 'step', value: step, onChange: setStep, options: stepOptions() }]}
        onClearAll={() => setStep('')}
      />
      <Toolbar
        label="processing"
        actions={[
          {
            id: 'retry-all',
            label: 'retry all failed',
            icon: <RotateCcw size={15} />,
            emphasized: true,
            disabled: !canRetry || total === 0,
            loading: all.busy,
            onSelect: () => {
              all.clear();
              outcome.clear();
              setConfirmAll(true);
            },
          },
          { id: 'refresh', label: 'refresh', icon: <RefreshCw size={14} />, onSelect: refetch },
        ]}
      />
      {o &&
        (o.retry.available ? (
          <Facts items={retryFacts(o.retry)} aria-label="retry policy" className="kat__facts-row kat__policy" />
        ) : (
          <Banner state="warning" details={o.retry.reason || undefined}>
            {RETRIES_UNAVAILABLE}
          </Banner>
        ))}
      {outcome.banner}
      {error && !refused && <ReadFailed what="the steps" error={error} onRetry={refetch} />}

      {(loading || refused) && !o ? (
        <div className="kat__state">
          <Spinner /> <Text variant="muted">loading processing…</Text>
        </div>
      ) : o ? (
        <>
          {/* where no step counts anything, the empty state alone: the columns
              over it are wider than a phone at a large text */}
          {shownSteps.length === 0 ? (
            <Nothing title={EMPTY.steps} />
          ) : (
            <DataTable
              columns={countCols}
              rows={shownSteps}
              rowKey={(r) => r.step}
              aria-label="steps"
              popinBelow={STEPS_POPIN}
              className="kat__fit"
              stickyHeader={false}
              dense
            />
          )}
          <div className="kat__section">
            <h3 className="kat__h3">
              failed steps <span className="kat__count">{fmtCount(total)}</span>
            </h3>
            {total > o.failed.length && (
              <Facts items={[{ name: 'shown', value: `${fmtCount(o.failed.length)} of ${fmtCount(total)}` }]} aria-label="shown" />
            )}
          </div>
          <FailedStepsTable
            rows={o.failed}
            maxAttempts={o.retry.maxAttempts}
            now={now}
            canRetry={canRetry}
            busyKey={busy}
            onRetry={(f) => void retryOne(f)}
          />
        </>
      ) : null}

      {confirmAll && (
        <Modal
          open
          onClose={() => setConfirmAll(false)}
          title="retry failed steps"
          footer={
            <>
              <Button variant="ghost" size="sm" onClick={() => setConfirmAll(false)}>
                cancel
              </Button>
              <Button size="sm" leading={<RotateCcw size={13} />} loading={all.busy} onClick={() => void retryAll()}>
                retry {fmtCount(total)}
              </Button>
            </>
          }
        >
          <div className="kat__form">
            {all.banner}
            <Facts items={retryAllDialogFacts(total, step || null)} aria-label="retry failed steps" />
          </div>
        </Modal>
      )}
    </div>
  );
}
