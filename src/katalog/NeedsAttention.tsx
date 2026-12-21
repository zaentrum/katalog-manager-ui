import { useCallback, useEffect, useState } from 'react';
import { Button, EmptyState, Heading, NumberCell, Table } from '@nalet/design-system';
import type { TableColumn } from '@nalet/design-system';
import { Link, useNavigate } from 'react-router-dom';
import { useGql } from '../lib/gql';
import { stepLabel, withoutYear } from './processing';
import { checkFactsNow, type ComplianceSummary } from './compliance';
import { CheckFacts } from './CheckFacts';
import { fmtCount } from './numbers';
import { latestFailed, nothingToFix, ruleRows, rulesHandOver, type RuleRow } from './attention';
import { useRereadCounts } from './KatalogLayout';
import { CouldntLoad, Loading, ReadFailed } from './States';
import { FailedStepsTable, type FailedStep } from './FailedSteps';
import { failureText } from './outcome';
import { useOutcome } from './useOutcome';
import { couldnt, retryAnswer } from './words';

interface Failed {
  failed: FailedStep[];
  failedTotal: number;
  retry: { available: boolean; maxAttempts: number };
}

interface Report {
  evaluatedAt: string | null;
  evaluating: boolean;
  checkedTitles: number | null;
  matching: { titles: number };
  summary: ComplianceSummary[];
}

// the operations the views processing and rules read
const FAILED_Q = `query AttentionFailed {
  processingOverview(limit: 100) {
    failed { itemId itemTitle itemType seriesTitle seasonNumber episodeNumber year step failures lastError failedAt nextRetryAt }
    failedTotal
    retry { available maxAttempts }
  }
}`;
// as a katalog-manager whose failed steps have no year takes it
const FAILED_Q_YEARLESS = FAILED_Q.replace(' year ', ' ');
const RULES_Q = `query AttentionRules {
  libraryCompliance(first: 0) {
    evaluatedAt evaluating checkedTitles
    matching { titles }
    summary { rule titles packageBytes estimatedBytes withoutEstimate evaluated }
  }
}`;
const RETRY_STEP = `mutation($i:ID!,$s:String!){ retryStep(itemId:$i, step:$s){ retried status message } }`;

type Part<T> = { data: T | null; error: unknown; loading: boolean };

// usePart reads one part when the view opens, each time it comes back to the
// front, and on reload.
function usePart<T>(read: () => Promise<T>): Part<T> & { reload: () => void } {
  const [state, setState] = useState<Part<T>>({ data: null, error: null, loading: true });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    read().then(
      (data) => live && setState({ data, error: null, loading: false }),
      (error) => live && setState((s) => ({ data: s.data, error, loading: false })),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  useEffect(() => {
    const back = () => document.visibilityState === 'visible' && reload();
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [reload]);
  return { ...state, reload };
}

// NeedsAttention is what an admin opens catalog admin to fix: the processing
// steps that failed, and the titles that break a rule, each part under its
// heading with its count.
export function NeedsAttention() {
  const gql = useGql();
  const nav = useNavigate();
  const rereadCounts = useRereadCounts();
  // a katalog-manager older than the year refuses it: the failed steps are
  // read again without it
  const failed = usePart(() =>
    gql<{ processingOverview: Failed }>(FAILED_Q)
      .catch((e) => {
        if (!withoutYear(failureText(e))) throw e;
        return gql<{ processingOverview: Failed }>(FAILED_Q_YEARLESS);
      })
      .then((d) => d.processingOverview),
  );
  const rules = usePart(() => gql<{ libraryCompliance: Report }>(RULES_Q).then((d) => d.libraryCompliance));
  const [busy, setBusy] = useState<string | null>(null);
  const outcome = useOutcome();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => setNow(Date.now()), [failed.data]);

  const head = (
    <Heading level={2} id="attention-title">
      needs attention
    </Heading>
  );

  if ((failed.loading && !failed.data && !failed.error) || (rules.loading && !rules.data && !rules.error)) {
    return (
      <section className="kat__attention" aria-labelledby="attention-title">
        {head}
        <Loading what="Loading what needs attention" />
      </section>
    );
  }

  const failedTotal = failed.data?.failedTotal;
  const breaking = rules.data?.matching.titles;
  if (!failed.error && !rules.error && nothingToFix(failedTotal, breaking)) {
    return (
      <section className="kat__attention" aria-labelledby="attention-title">
        {head}
        <EmptyState
          illustration="empty"
          headingLevel={3}
          title="nothing needs attention"
          actions={
            <Button size="sm" onClick={() => nav('/scans')}>
              open scans
            </Button>
          }
        />
      </section>
    );
  }

  async function retry(f: FailedStep) {
    const key = `${f.itemId}/${f.step}`;
    setBusy(key);
    try {
      await outcome.attempt(couldnt('retry', stepLabel(f.step)), async () => {
        const d = await gql<{ retryStep: { retried: boolean; message: string } }>(RETRY_STEP, { i: f.itemId, s: f.step });
        failed.reload();
        return retryAnswer(d.retryStep.retried, d.retryStep.message);
      });
    } finally {
      setBusy(null);
      // the number in the side navigation follows what the retry did
      rereadCounts();
    }
  }

  const rows = rules.data ? ruleRows(rules.data.summary) : [];
  const ruleCols: TableColumn<RuleRow>[] = [
    {
      key: 'name',
      header: 'rule',
      render: (r) => (
        <Link to="/rules" state={rulesHandOver(r.rule)}>
          {r.name}
        </Link>
      ),
    },
    { key: 'titles', header: 'titles', align: 'right', render: (r) => <NumberCell value={r.titles} /> },
  ];

  return (
    <section className="kat__attention" aria-labelledby="attention-title">
      {head}
      {outcome.banner}

      <div className="kat__attention-part">
        <h3 className="kat__h3">
          failed steps{failed.data && <span className="kat__count"> {fmtCount(failed.data.failedTotal)}</span>}
        </h3>
        {failed.error && failed.data && <ReadFailed what="the failed steps" error={failureText(failed.error)} onRetry={failed.reload} />}
        {failed.error && !failed.data ? (
          <CouldntLoad what="the failed steps" error={failureText(failed.error)} onRetry={failed.reload} size="sm" headingLevel={4} />
        ) : failed.data && failed.data.failedTotal > 0 ? (
          <>
            <FailedStepsTable
              rows={latestFailed(failed.data.failed)}
              maxAttempts={failed.data.retry.maxAttempts}
              now={now}
              canRetry={failed.data.retry.available}
              busyKey={busy}
              onRetry={(f) => void retry(f)}
            />
            <Link className="nc-link kat__more-link" to="/processing">
              all in processing
            </Link>
          </>
        ) : failed.data ? (
          <EmptyState illustration="empty" size="sm" headingLevel={4} title="no failed steps" />
        ) : null}
      </div>

      <div className="kat__attention-part">
        <h3 className="kat__h3">
          titles that break a rule{rules.data && <span className="kat__count"> {fmtCount(rules.data.matching.titles)}</span>}
        </h3>
        {rules.error && rules.data && <ReadFailed what="the rules’ report" error={failureText(rules.error)} onRetry={rules.reload} />}
        {rules.error && !rules.data ? (
          <CouldntLoad what="the rules’ report" error={failureText(rules.error)} onRetry={rules.reload} size="sm" headingLevel={4} />
        ) : rules.data ? (
          <>
            <CheckFacts items={checkFactsNow(rules.data.evaluating, rules.data.evaluatedAt, rules.data.checkedTitles, rules.data.matching.titles)} />
            {rows.length > 0 && <Table columns={ruleCols} rows={rows} rowKey={(r) => r.rule} dense aria-label="titles that break a rule, per rule" />}
            <Link className="nc-link kat__more-link" to="/rules">
              all in rules
            </Link>
          </>
        ) : null}
      </div>
    </section>
  );
}
