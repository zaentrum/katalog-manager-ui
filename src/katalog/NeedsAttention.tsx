import { useCallback, useEffect, useRef, useState } from 'react';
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
import { CHECK_WORDS, couldnt, retryAnswer } from './words';
import { CHECKS_STEP, checksQuery, noChecks, noMatching, readChecks, type CheckRow, type Checks, type ChecksPage } from './checks';
import { askCounted, viewersCounted } from './match';
import { MatchChecks } from './MatchChecks';
import { useMatchByHand } from './MatchByHand';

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

const NO_CHECKS: Checks = { rows: [], total: 0 };

// NeedsAttention is what an admin opens catalog admin to fix: the processing
// steps that failed, the titles that break a rule and the matches to check
// (K.C51), each part under its heading with its count.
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

  // the matches to check: the first rows, ten more at each "show more"; a
  // katalog-manager without them has none
  const [shown, setShown] = useState(CHECKS_STEP);
  const checks = usePart(() =>
    noMatching.current
      ? Promise.resolve(NO_CHECKS)
      : readChecks(shown, (vars) => askCounted(viewersCounted, (viewers) => gql<ChecksPage>(checksQuery(viewers), vars))).catch((e) => {
          if (!noChecks(failureText(e))) throw e;
          noMatching.current = true;
          return NO_CHECKS;
        }),
  );
  // counts the matches by hand: a title's poster keeps its address when its
  // match changes, so a row that stays loads it anew
  const [round, setRound] = useState(0);
  const match = useMatchByHand(outcome.sink, () => {
    setRound((n) => n + 1);
    checks.reload();
    rereadCounts();
  });
  // where the focus goes once the row it was on, or the button, has gone: the
  // row's place in the list, and the title that was opened from it
  const wanted = useRef<{ index: number; id?: string } | null>(null);
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const w = wanted.current;
    if (!w || match.isOpen || checks.loading || !checks.data) return;
    const rows = checks.data.rows;
    if (w.id ? rows.some((r) => r.item.id === w.id) : rows.length <= w.index) return;
    wanted.current = null;
    // the focus that has a place keeps it
    if (document.activeElement && document.activeElement !== document.body) return;
    const buttons = section.current?.querySelectorAll<HTMLElement>('.kat__check-go');
    const to = buttons?.length ? buttons[Math.min(w.index, buttons.length - 1)] : section.current?.querySelector<HTMLElement>('#attention-title');
    to?.focus();
  }, [checks.data, checks.loading, match.isOpen]);

  function openMatch(row: CheckRow, index: number) {
    wanted.current = { index, id: row.item.id };
    match.open(row.item.id);
  }

  function showMore() {
    wanted.current = { index: checks.data?.rows.length ?? 0 };
    setShown((n) => n + CHECKS_STEP);
    checks.reload();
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

  const loading = (failed.loading && !failed.data && !failed.error) || (rules.loading && !rules.data && !rules.error) || (checks.loading && !checks.data && !checks.error);
  const toCheck = checks.data?.total ?? 0;
  const nothing = !failed.error && !rules.error && !checks.error && nothingToFix(failed.data?.failedTotal, rules.data?.matching.titles, checks.data?.total ?? null);

  const parts = (
    <>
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

      {/* left out where there is none and nothing to say of it */}
      {(toCheck > 0 || !!checks.error) && (
        <div className="kat__attention-part">
          <h3 className="kat__h3">
            {CHECK_WORDS.heading}
            {checks.data && <span className="kat__count"> {fmtCount(toCheck)}</span>}
          </h3>
          {checks.error && checks.data && <ReadFailed what="the matches to check" error={failureText(checks.error)} onRetry={checks.reload} />}
          {checks.error && !checks.data ? (
            <CouldntLoad what="the matches to check" error={failureText(checks.error)} onRetry={checks.reload} size="sm" headingLevel={4} />
          ) : checks.data ? (
            <MatchChecks rows={checks.data.rows} total={toCheck} busy={checks.loading} round={round} onMatch={openMatch} onMore={showMore} />
          ) : null}
        </div>
      )}
    </>
  );

  // one tree for every state: the dialog stays where it is when the last row
  // goes behind it
  return (
    <section className="kat__attention" aria-labelledby="attention-title" ref={section}>
      <Heading level={2} id="attention-title" tabIndex={-1}>
        needs attention
      </Heading>
      {outcome.banner}
      {loading ? (
        <Loading what="Loading what needs attention" />
      ) : nothing ? (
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
      ) : (
        parts
      )}
      {match.node}
    </section>
  );
}
