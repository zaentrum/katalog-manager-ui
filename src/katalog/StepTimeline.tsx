import { useEffect, useMemo, useState } from 'react';
import { Banner, Button, Facts, Status, Text } from '@nalet/design-system';
import type { Fact } from '@nalet/design-system';
import { RotateCcw } from 'lucide-react';
import { useQuery } from '../lib/useQuery';
import { useGql } from '../lib/gql';
import { useCatalogStream, debounced } from '../lib/stream';
import { fmtTime, statusState } from './status';
import { useOutcome } from './useOutcome';
import { Loading, ReadFailed } from './States';
import { RETRIES_UNAVAILABLE, EMPTY, couldnt, retryAnswer } from './words';
import { retryStepLabel, retryTerm } from './attention';
import { canRetry, inPipelineOrder, stepFacts, stepLabel, stepStatusText, type StepRun } from './processing';

// The item's steps with what katalog-manager keeps of their retries. Asked
// apart from the item, so the rest of the item page still reads from a
// katalog-manager older than the retries: the console is released apart
// from it.
const STEPS_Q = `query ItemSteps($id: ID!) {
  item(id: $id) {
    processingSteps {
      step status attempts error startedAt finishedAt updatedAt failures lastError nextRetryAt dispatchedAt
    }
  }
  retryPolicy { available reason maxAttempts }
}`;
const RETRY_STEP = `mutation($i:ID!,$s:String!){ retryStep(itemId:$i, step:$s){ retried status message } }`;

interface Policy {
  available: boolean;
  reason: string | null;
  maxAttempts: number;
}

// StepTimeline lists an item's steps in pipeline order, each with its
// status, attempts, error and retry, and retries a failed one.
export function StepTimeline({ itemId }: { itemId: string }) {
  const gql = useGql();
  const { data, loading, error, refetch } = useQuery<{ item: { processingSteps: StepRun[] } | null; retryPolicy: Policy }>(
    STEPS_Q,
    { id: itemId },
    [itemId],
  );
  const [busy, setBusy] = useState<string | null>(null);
  const outcome = useOutcome();
  const [now, setNow] = useState(() => Date.now());

  // The steps move as the pipeline does: refresh on this item's events.
  const refresh = useMemo(() => debounced(refetch, 800), [refetch]);
  useCatalogStream((n) => {
    if (!n.itemId || n.itemId === itemId || n.type === 'reconnected') refresh();
  });
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  async function retry(step: string) {
    setBusy(step);
    try {
      await outcome.attempt(couldnt('retry', stepLabel(step)), async () => {
        const d = await gql<{ retryStep: { retried: boolean; message: string } }>(RETRY_STEP, { i: itemId, s: step });
        refetch();
        return retryAnswer(d.retryStep.retried, d.retryStep.message);
      });
    } finally {
      setBusy(null);
    }
  }

  if (loading && !data) return <Loading what="loading steps…" />;
  if (error && !data) return <ReadFailed what="the steps" error={error} onRetry={refetch} />;
  const steps = inPipelineOrder(data?.item?.processingSteps ?? []);
  const policy = data?.retryPolicy;
  const max = policy?.available ? policy.maxAttempts : null;

  return (
    <div>
      {policy && !policy.available && (
        <Banner state="warning" details={policy.reason || undefined}>
          {RETRIES_UNAVAILABLE}
        </Banner>
      )}
      {outcome.banner}
      {steps.length === 0 ? (
        <Text variant="muted">{EMPTY.steps}</Text>
      ) : (
        <ul className="kat__timeline" aria-label="steps">
          {steps.map((s) => {
            const state = statusState(s.status);
            const err = s.status === 'failed' ? s.lastError || s.error : null;
            const earlier = s.status !== 'failed' && s.lastError ? s.lastError : null;
            // the step's own facts, then where its retry stands (a failed step)
            const facts: Fact[] = [
              ...stepFacts(s, max),
              ...(s.status === 'failed'
                ? [
                    { name: 'retry', value: <Status {...retryTerm(s, max, now)} /> },
                    { name: 'next try', value: s.nextRetryAt ? fmtTime(s.nextRetryAt) : null },
                  ]
                : []),
            ];
            return (
              <li key={s.step} className="kat__event kat__step" aria-label={stepLabel(s.step)}>
                <span className={`kat__event-dot kat__dot--${state}`} aria-hidden />
                <div className="kat__event-body">
                  <div className="kat__event-line">
                    <strong>{stepLabel(s.step)}</strong>{stepLabel(s.step) !== s.step && <> <span className="kat__muted kat__mono">{s.step}</span></>}
                  </div>
                  {facts.length > 0 && <Facts aria-label={`${stepLabel(s.step)}, facts`} items={facts} />}
                  {err && <div className="kat__err kat__step-err">{err}</div>}
                  {earlier && <Facts aria-label={`${stepLabel(s.step)}, earlier error`} items={[{ name: 'earlier error', value: earlier }]} />}
                </div>
                <Status state={state} text={stepStatusText(s.status)} />
                {canRetry(s) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={retryStepLabel(s.step)}
                    leading={<RotateCcw size={13} />}
                    disabled={policy ? !policy.available : false}
                    loading={busy === s.step}
                    onClick={() => void retry(s.step)}
                  >
                    retry
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
