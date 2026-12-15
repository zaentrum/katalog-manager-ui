import { useCallback, useEffect, useState } from 'react';
import { Button, EmptyState, Facts, Heading, Status, Table, Text } from '@nalet/design-system';
import type { TableColumn } from '@nalet/design-system';
import { RotateCcw } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useGql } from '../lib/gql';
import { BASE_NOSLASH } from '../lib/basepath';
import { fmtTime } from './status';
import { attemptsText, catalogItemHref, failedTitle, stepLabel } from './processing';
import { checkFacts, type ComplianceSummary } from './compliance';
import { fmtCount } from './numbers';
import { latestFailed, nothingToFix, retryLabel, retryTerm, ruleRows, rulesHandOver, type RuleRow } from './attention';
import { useRereadCounts } from './KatalogLayout';
import { CouldntLoad, Loading, ReadFailed } from './States';
import { failureText } from './outcome';
import { useOutcome } from './useOutcome';
import { couldnt, retryAnswer } from './words';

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
    failed { itemId itemTitle itemType seriesTitle seasonNumber episodeNumber step failures lastError failedAt nextRetryAt }
    failedTotal
    retry { available maxAttempts }
  }
}`;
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
  const failed = usePart(() => gql<{ processingOverview: Failed }>(FAILED_Q).then((d) => d.processingOverview));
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
          description="No processing step has failed, and every title keeps the rules."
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

  const max = failed.data?.retry.maxAttempts;
  const failedCols: TableColumn<FailedStep>[] = [
    {
      key: 'itemTitle',
      header: 'title',
      render: (r) => (
        <a className="kat__rowlink" href={catalogItemHref(BASE_NOSLASH, r.itemId)}>
          {failedTitle(r)}
        </a>
      ),
    },
    { key: 'step', header: 'step', render: (r) => stepLabel(r.step) },
    { key: 'failures', header: 'attempts', align: 'right', render: (r) => <span className="kat__mono">{attemptsText(r.failures, max)}</span> },
    {
      key: 'lastError',
      header: 'last error',
      render: (r) =>
        r.lastError ? (
          <span className="kat__err kat__clip" title={r.lastError}>
            {r.lastError}
          </span>
        ) : (
          <span className="kat__muted">—</span>
        ),
    },
    { key: 'failedAt', header: 'failed', render: (r) => <span className="kat__nowrap">{fmtTime(r.failedAt)}</span> },
    { key: 'retry', header: 'retry', render: (r) => <Status {...retryTerm(r, max, now)} /> },
    { key: 'nextRetryAt', header: 'next try', render: (r) => <span className="kat__nowrap">{fmtTime(r.nextRetryAt)}</span> },
    {
      key: 'itemId',
      header: '',
      align: 'right',
      render: (r) => (
        <Button
          variant="ghost"
          size="sm"
          aria-label={retryLabel(r)}
          leading={<RotateCcw size={13} />}
          disabled={!failed.data?.retry.available}
          loading={busy === `${r.itemId}/${r.step}`}
          onClick={() => void retry(r)}
        >
          retry
        </Button>
      ),
    },
  ];

  const rows = rules.data ? ruleRows(rules.data.summary) : [];
  const ruleCols: TableColumn<RuleRow>[] = [
    {
      key: 'name',
      header: 'rule',
      render: (r) => (
        <Link className="kat__rowlink" to="/rules" state={rulesHandOver(r.rule)}>
          {r.name}
        </Link>
      ),
    },
    { key: 'titles', header: 'titles', align: 'right', render: (r) => <span className="kat__num">{fmtCount(r.titles)}</span> },
  ];

  return (
    <section className="kat__attention" aria-labelledby="attention-title">
      {head}
      {outcome.banner}

      <div className="kat__attention-part">
        <h3 className="kat__h3">
          failed steps{failed.data && <span className="kat__count"> {fmtCount(failed.data.failedTotal)}</span>}
        </h3>
        {failed.error && failed.data && <ReadFailed error={failureText(failed.error)} onRetry={failed.reload} />}
        {failed.error && !failed.data ? (
          <CouldntLoad what="the failed steps" error={failureText(failed.error)} onRetry={failed.reload} size="sm" headingLevel={4} />
        ) : failed.data && failed.data.failedTotal > 0 ? (
          <>
            <Table columns={failedCols} rows={latestFailed(failed.data.failed)} rowKey={(r) => `${r.itemId}/${r.step}`} dense aria-label="failed steps" />
            <Link className="kat__more-link" to="/processing">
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
        {rules.error && rules.data && <ReadFailed error={failureText(rules.error)} onRetry={rules.reload} />}
        {rules.error && !rules.data ? (
          <CouldntLoad what="the rules’ report" error={failureText(rules.error)} onRetry={rules.reload} size="sm" headingLevel={4} />
        ) : rules.data ? (
          <>
            {rules.data.evaluating ? (
              <Text variant="muted">Checking the titles…</Text>
            ) : (
              <Facts items={checkFacts(rules.data.evaluatedAt, rules.data.checkedTitles, rules.data.matching.titles)} aria-label="the check" />
            )}
            {rows.length > 0 && <Table columns={ruleCols} rows={rows} rowKey={(r) => r.rule} dense aria-label="titles that break a rule, per rule" />}
            <Link className="kat__more-link" to="/rules">
              all in rules
            </Link>
          </>
        ) : null}
      </div>
    </section>
  );
}
