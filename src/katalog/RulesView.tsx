import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { useAuth } from 'react-oidc-context';
import { useLocation } from 'react-router-dom';
import {
  ActionMenu,
  Badge,
  Banner,
  Button,
  Card,
  DataTable,
  EmptyState,
  Facts,
  FilterBar,
  Heading,
  KeepCase,
  Modal,
  NumberCell,
  SelectionToolbar,
  SkipLink,
  Spinner,
  Status,
  Text,
  toast,
} from '@nalet/design-system';
import type { DataTableColumn, Illustration } from '@nalet/design-system';
import { BY_RULE_POPIN, RESULTS_WIDE_QUERY, resultsPopin } from './tables';
import { useMediaQuery } from '../lib/useMediaQuery';
import { Download, FileVideo, RefreshCw } from 'lucide-react';
import { KATALOG_BASE, useGql } from '../lib/gql';
import { useQuery } from '../lib/useQuery';
import { reaching } from '../lib/errors';
import { BASE_NOSLASH } from '../lib/basepath';
import { fmtTime } from './status';
import { catalogItemHref } from './processing';
import { checkFinished, handedRules } from './attention';
import { useRereadCounts } from './KatalogLayout';
import { CheckFacts } from './CheckFacts';
import { Nothing } from './States';
import { EMPTY, ROW_WORDS, STALE_LIST, couldnt } from './words';
import { causeFacts, failedAs, failureText, type Sink } from './outcome';
import { fmtCount } from './numbers';
import { useDialog } from './useOutcome';
import {
  CLEARED_FILTER,
  DEFAULT_FILTER,
  DEFAULT_ORDER,
  KIND_OPTIONS,
  NO_SELECTION,
  RESULT_COLUMNS,
  appendRows,
  audioLines,
  bitrateText,
  canProcess,
  checkFactsNow,
  notJudgedBanner,
  checkState,
  checkedRules,
  checkedSummary,
  confirmBody,
  confirmFacts,
  countText,
  csvFileName,
  csvUrl,
  deletesOriginals,
  dispositionName,
  emptyState,
  ESTIMATE,
  everChecked,
  filterKey,
  filterVariables,
  fmtBitrate,
  hiddenCount,
  RULE_ORDER,
  inRuleOrder,
  isBlocked,
  isFiltering,
  isOnlyRule,
  keepChecked,
  loadFailure,
  matchingScope,
  notQueuedBanner,
  offersMatching,
  orderOf,
  outcomeTag,
  pickRule,
  pollMs,
  processLabel,
  queueFacts,
  resultsTable,
  rowControlNames,
  rowDetails,
  rowName,
  rowPlace,
  rowStatus,
  rowTitle,
  rowsScope,
  ruleTag,
  savingBytes,
  select,
  selectedCount,
  refusedBanner,
  refusedMatching,
  WITHOUT_ESTIMATE,
  hiddenFacts,
  type ReportRead,
  NO_READ,
  readFailed,
  readLanded,
  wholeList,
  TITLES_ID,
  leftCount,
  leftFacts,
  selectionText,
  showQueued,
  signedSizeText,
  sizeText,
  queueFailure,
  staleFacts,
  scopeFacts,
  summaryNote,
  summaryWithoutEstimate,
  titlesOf,
  workerName,
  type ComplianceFilter,
  type ComplianceKind,
  type ComplianceOrder,
  type ComplianceProcessing,
  type ComplianceQueued,
  type ComplianceReport,
  type ComplianceRow,
  type ComplianceRule,
  type ComplianceSummary,
  type ComplianceTotals,
  type Fact,
  type ProcessScope,
  type WorkerRules,
} from './compliance';

// katalog-manager answers a page of this many titles at a time.
const PAGE = 100;

// everyRule: the summary's titles are every rule's, whatever rules the
// filter names; while it names some, how many of them have no estimate is
// read beside the report
const REPORT_Q = `query Rules($kind: ComplianceKind, $rules: [ComplianceRule!], $search: String, $sort: ComplianceSort, $descending: Boolean, $first: Int, $after: String, $everyRule: Boolean!) {
  libraryCompliance(kind: $kind, rules: $rules, search: $search, sort: $sort, descending: $descending, first: $first, after: $after) {
    rules {
      transcoder { worker version reportedAt rules { key label value detail } }
      packager { worker version reportedAt rules { key label value detail } }
    }
    notEvaluated evaluatedAt evaluating
    matching { titles originalBytes packageBytes estimatedBytes withoutEstimate }
    queueable { titles originalBytes packageBytes estimatedBytes withoutEstimate fingerprint }
    queue { queued processing processed failed }
    processing { originals inflight window }
    summary { rule titles packageBytes estimatedBytes withoutEstimate evaluated }
    rows {
      itemId title year kind seriesId seriesTitle season episode
      resolution videoCodec videoBitrate videoBitrateEstimated bitrateCap packageAudio originalAudio
      findings { rule text measured limit detail }
      originalBytes packageBytes estimatedBytes outcome queue queueReason queueDetail reworkBlocked evaluatedAt
    }
    nextCursor
  }
  everyRule: libraryCompliance(kind: $kind, search: $search, first: 0) @include(if: $everyRule) {
    matching { withoutEstimate }
  }
}`;
// Every title the check looked at and every one that breaks a rule, whatever
// the filter: the check's line and the filter bar's "230 of 279"; and when it
// looked, for the check's line while no title is of the filter's kind and
// search
const ALL_Q = `query RulesAll { libraryCompliance(first: 1) { checkedTitles evaluatedAt matching { titles } } }`;
const QUEUED = `queued alreadyQueued skipped skippedTitles { itemId title reason } message queuedText alreadyText notQueuedText`;
const QUEUE_ITEMS = `mutation($items: [ID!]!) { queueRework(items: $items) { ${QUEUED} } }`;
// expected and fingerprint: the titles the confirm named, their number and
// their set's; katalog-manager queues none when the filter matches others
// by then
const QUEUE_MATCHING = `mutation($kind: ComplianceKind, $rules: [ComplianceRule!], $search: String, $expected: Int!, $fingerprint: String!) {
  queueReworkMatching(kind: $kind, rules: $rules, search: $search, expected: $expected, fingerprint: $fingerprint) { ${QUEUED} }
}`;
const CHECK = `mutation($kind: ComplianceKind) { refreshCompliance(kind: $kind) }`;

/** Titles the confirm asks about: those named, or every title that matches
 *  the filter; and how this installation processes them, as the report said
 *  when the confirm opened. */
interface Processing {
  scope: ProcessScope;
  items: string[];
  matching: ComplianceFilter | null;
  // the set of every match the confirm named, as the report fingerprinted it
  fingerprint: string;
  // from the selection toolbar: once queued, the selection is cleared
  bulk: boolean;
  settings: ComplianceProcessing | null;
}

/** A banner about something that failed: what, and the technical detail
 *  for under "details". */
interface Problem {
  state: 'warning' | 'error';
  text: string;
  detail: string;
  // names and their values under details, in place of detail
  facts?: readonly { name: string; value: string }[];
  retry: boolean;
}

type Reading = 'first' | 'more' | 'refresh';

// useReport reads the report a page at a time, in the order asked for: a
// change of the filter or of the order reads it afresh from the top, "show
// more" adds the next page, and a refresh reads as many rows again as are
// shown, so people keep their place and the rows' statuses are current. A
// response for a filter or an order changed since is dropped.
function useReport(filter: ComplianceFilter, order: ComplianceOrder) {
  const gql = useGql();
  const key = `${filterKey(filter)}|${order.sort}|${order.descending}`;
  // the report, its rows and the filter they were read with, together; the
  // summary's titles with no estimate, the error of a failed read
  const [held, setRead] = useState<ReportRead>(NO_READ);
  const { report, rows, filter: readWith, unestimated, error, loadedAt } = held;
  const [loading, setLoading] = useState<Reading | null>('first');
  const seq = useRef(0);
  const at = useRef({
    vars: { ...filterVariables(filter), ...order },
    filter,
    rows: [] as ComplianceRow[],
    cursor: null as string | null,
    busy: false,
  });
  // the latest fetcher: a silent renew of the token does not read the report again
  const gqlRef = useRef(gql);
  gqlRef.current = gql;

  const read = useCallback(async (how: Reading) => {
    const s = at.current;
    if (how === 'more' && !s.cursor) return;
    const id = ++seq.current;
    s.busy = true;
    setLoading(how);
    try {
      const first = how === 'refresh' ? Math.max(PAGE, s.rows.length) : PAGE;
      const d = await gqlRef.current<{
        libraryCompliance: ComplianceReport;
        everyRule?: { matching: Pick<ComplianceTotals, 'withoutEstimate'> };
      }>(REPORT_Q, {
        ...s.vars,
        everyRule: !!s.vars.rules?.length,
        first,
        after: how === 'more' ? s.cursor : null,
      });
      if (id !== seq.current) return;
      const r = d.libraryCompliance;
      s.rows = how === 'more' ? appendRows(s.rows, r.rows) : r.rows;
      s.cursor = r.nextCursor;
      setRead(
        readLanded({
          report: r,
          rows: s.rows,
          filter: s.filter,
          unestimated: summaryWithoutEstimate(s.vars.rules, r.matching, d.everyRule?.matching),
          at: Date.now(),
        }),
      );
    } catch (e) {
      if (id === seq.current) setRead((prev) => readFailed(prev, e));
    } finally {
      if (id === seq.current) {
        s.busy = false;
        setLoading(null);
      }
    }
  }, []);

  useEffect(() => {
    at.current.vars = { ...filterVariables(filter), sort: order.sort, descending: order.descending };
    // the filter the reads from here on are made with
    at.current.filter = filter;
    at.current.cursor = null;
    void read('first');
    return () => {
      seq.current++;
      at.current.busy = false;
    };
    // the report is read again only when the filter asks for other titles,
    // or the order is another
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, read]);

  const refresh = useCallback(() => void read('refresh'), [read]);
  const more = useCallback(() => void read('more'), [read]);
  // a poll leaves a read under way alone
  const poll = useCallback(() => {
    if (!at.current.busy) void read('refresh');
  }, [read]);
  return { report, rows, readWith, unestimated, error, loadedAt, loading, refresh, more, poll };
}

// useDebounced is value once it has held still for ms: the search asks
// katalog-manager when the typing stops, not at every key.
function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

// useDownload fetches a file katalog-manager serves behind its auth and
// saves it under the name katalog-manager gives it, else fallback: a link
// can't send the Authorization header, so the bytes are fetched like every
// other API call and handed to the browser as a blob.
function useDownload() {
  const auth = useAuth();
  // read the token at fetch time: a silent renew must not change the function
  const token = useRef(auth.user?.access_token);
  token.current = auth.user?.access_token;
  return useCallback(async (url: string, fallback: string) => {
    const bearer = token.current;
    const res = await reaching(fetch(url, { headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} }));
    if (!res.ok) throw new Error(`katalog-manager ${res.status}`);
    const href = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = href;
    a.download = dispositionName(res.headers.get('Content-Disposition')) ?? fallback;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // once the browser has taken the file
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
  }, []);
}

// isRule: a rule the console knows.
function isRule(r: string): r is ComplianceRule {
  return (RULE_ORDER as readonly string[]).includes(r);
}

// RulesView is the report of the titles that break the rules the transcoder
// and the packager report, as the check measured them: when it ran, how many
// titles break each rule and the queue's progress, the rules in force, and
// the titles with their measures, sorted on the server and saved as a CSV,
// processed again one at a time, by a selection or every one that matches,
// through the re-encode queue.
export function RulesView() {
  const gql = useGql();
  const download = useDownload();
  // a rule pressed in needs attention opens the view on that rule, of every
  // kind, as needs attention counts it
  const location = useLocation();
  const [handed] = useState(() => handedRules(location.state)?.filter(isRule) ?? null);
  const [kind, setKind] = useState<ComplianceKind | ''>(handed ? '' : DEFAULT_FILTER.kind);
  const [rules, setRules] = useState<ComplianceRule[]>(handed ? inRuleOrder(handed) : DEFAULT_FILTER.rules);
  const [typed, setTyped] = useState('');
  const search = useDebounced(typed, 300);
  const filter = useMemo<ComplianceFilter>(() => ({ kind, rules, search }), [kind, rules, search]);
  const key = filterKey(filter);
  const [order, setOrder] = useState<ComplianceOrder>(DEFAULT_ORDER);
  const { report, rows, readWith, unestimated, error, loadedAt, loading, refresh, more, poll } = useReport(filter, order);
  const all = useQuery<{ libraryCompliance: { checkedTitles: number | null; evaluatedAt: string | null; matching: { titles: number } } }>(ALL_Q);
  const [sel, dispatch] = useReducer(select, NO_SELECTION);
  const [processing, setProcessing] = useState<Processing | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  // where a send's answer goes once its dialog has been left: the page's banner
  // for a failure, a toast for a success
  const pageSink = useMemo<Sink>(
    () => ({
      show: (done, text, details) => {
        if (done) toast(text, { state: 'success' });
        else setProblem({ state: 'error', text, detail: details ?? '', retry: false });
      },
      fail: (e, asked) => {
        const p = failedAs(asked ?? null, e);
        setProblem({ state: 'error', text: p.text, detail: '', facts: p.facts, retry: false });
      },
      clear: () => setProblem(null),
    }),
    [],
  );
  // the queue dialog's send: its busy flag and failure are the page's, so a
  // dialog left and opened again shows the send under way
  const dialog = useDialog(!!processing, pageSink, `queue ${processing?.fingerprint ?? ''}`, () => {
    setProcessing(null);
    refresh();
    all.refetch();
  });
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  // every match refused, as it changed since the confirm: once the list is
  // read again, its rows on the screen are ticked, so the toolbar offers
  // every match as it is now
  const reoffer = useRef(false);
  const toolbar = useRef<HTMLDivElement>(null);
  // the titles' columns follow the screen's width alone (resultsPopin)
  const wide = useMediaQuery(RESULTS_WIDE_QUERY);
  const filters = useRef<HTMLDivElement>(null);

  // a change of the filter keeps the ticked rows; every match of another
  // filter is no selection any more. The order changes neither.
  useEffect(() => {
    dispatch({ type: 'filter', key });
  }, [key]);
  // rows read again: ticked rows as they are now
  useEffect(() => {
    // a ticked title the whole list no longer holds, that no filter hides,
    // is gone from the selection (wholeList: every row from one read, no check
    // running), unless no rule it breaks is checked now; the filter is the one
    // the rows were read with
    const unchecked = report?.summary.filter((s) => !s.evaluated).map((s) => s.rule);
    dispatch({ type: 'loaded', rows, filter: readWith ?? undefined, complete: wholeList(report, rows), unchecked });
    if (reoffer.current) {
      reoffer.current = false;
      dispatch({ type: 'clear' });
      dispatch({ type: 'page', on: true, rows });
    }
    // the rows are the trigger: the report and the filter they were read
    // with came out of the hook with them
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  // read again by itself while a check runs or the queue holds titles
  const every = pollMs(report, rows);
  useEffect(() => {
    if (!every) return;
    const t = setInterval(poll, every);
    return () => clearInterval(t);
  }, [every, poll]);

  // the rules the check holds the titles against: the summary and the filter
  // offer no other, and a rule ticked that it no longer holds them against
  // leaves the filter
  const checked = useMemo(() => checkedRules(report?.summary), [report?.summary]);
  useEffect(() => {
    setRules((rs) => keepChecked(rs, checked));
  }, [checked]);

  // a check that has run since: the counts of the check's line again
  const refetchAll = all.refetch;
  const rereadCounts = useRereadCounts();
  const checkedAt = report?.evaluatedAt;
  const lastCheck = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (checkedAt === undefined) return;
    if (checkFinished(lastCheck.current, checkedAt)) {
      refetchAll();
      // the number in the side navigation follows the check
      rereadCounts();
    }
    lastCheck.current = checkedAt;
  }, [checkedAt, refetchAll, rereadCounts]);

  // a read that failed with the list on the screen: a banner says how old it is
  const stale: Problem | null =
    report && error ? { state: 'warning', text: STALE_LIST, detail: '', facts: staleFacts(loadedAt, error), retry: true } : null;

  // after the dialog has closed and given the focus back to its opener
  const [refocus, setRefocus] = useState<string | null>(null);
  useEffect(() => {
    if (!refocus) return;
    if (refocus === 'toolbar') toolbar.current?.focus();
    else {
      Array.from(document.querySelectorAll<HTMLAnchorElement>('a.kat__cell-title'))
        .find((a) => a.getAttribute('href') === refocus)
        ?.focus();
    }
    setRefocus(null);
  }, [refocus]);
  // stable: the dialog would take its focus back to its first control on
  // every render of the tab otherwise
  const close = useCallback(() => setProcessing(null), []);
  const queued = useCallback(
    (r: ComplianceQueued, p: Processing) => {
      setProcessing(null);
      // titles the queue didn't take, or nothing queued at all, are a
      // failure: a warning banner
      // every match refused, as they changed: the cause is a term, the server's
      // words under details
      const refused = p.matching && refusedMatching(r) ? refusedBanner(r) : null;
      const notQueued = notQueuedBanner(r);
      setProblem(
        refused
          ? { state: 'warning', text: refused.text, detail: '', facts: refused.facts, retry: false }
          : notQueued
            ? { state: 'warning', text: notQueued.text, detail: notQueued.detail, retry: false }
            : null,
      );
      showQueued(r, toast);
      if (p.bulk) dispatch({ type: 'clear' });
      if (p.matching && refusedMatching(r)) reoffer.current = true;
      // the button that opened the dialog goes with the selection, or turns
      // disabled once the queue holds its title: the toolbar, or the title,
      // takes the focus instead
      setRefocus(p.bulk ? 'toolbar' : catalogItemHref(BASE_NOSLASH, p.items[0]));
      refresh();
      refetchAll();
    },
    [refresh, refetchAll],
  );
  // a dialog's send, the one mechanism: the answer is the dialog's while it is
  // open, the page's once it has been left
  function sendQueue(p: Processing) {
    acted();
    void dialog.send(
      couldnt('queue', p.scope.titles === 1 ? 'the title' : 'the titles'),
      async () => {
        const r = p.matching
          ? (
              await gql<{ queueReworkMatching: ComplianceQueued }>(QUEUE_MATCHING, {
                ...filterVariables(p.matching),
                expected: p.scope.titles,
                fingerprint: p.fingerprint,
              })
            ).queueReworkMatching
          : (await gql<{ queueRework: ComplianceQueued }>(QUEUE_ITEMS, { items: p.items })).queueRework;
        // nothing queued: the failure, the reason under details
        const refused = queueFailure(r, p.scope.titles, !!p.matching);
        if (refused) return { done: false, text: '', details: refused.details };
        queued(r, p);
        return { done: true, text: '' };
      },
      close,
    );
  }
  async function checkAgain() {
    setChecking(true);
    setProblem(null);
    try {
      await gql<{ refreshCompliance: boolean }>(CHECK, { kind: filter.kind || null });
    } catch (e) {
      setProblem({ state: 'error', text: couldnt('start', 'a check'), detail: '', facts: causeFacts(failureText(e)), retry: false });
    } finally {
      setChecking(false);
      refresh();
    }
  }

  // every row the filter matches, in the table's order, as a CSV
  async function saveCsv() {
    setSaving(true);
    try {
      await download(csvUrl(KATALOG_BASE, filter, order), csvFileName(filter.kind, report?.evaluatedAt ?? null));
    } catch (e) {
      setProblem({ state: 'error', text: couldnt('download', 'the CSV'), detail: '', facts: causeFacts(failureText(e)), retry: false });
    } finally {
      setSaving(false);
    }
  }

  // the person's own changes of the filter and sends: what the reads dropped
  // is said no longer once nothing is ticked
  function acted() {
    dispatch({ type: 'acted' });
  }
  function filterKind(v: ComplianceKind | '') {
    acted();
    setKind(v);
  }
  function filterRules(v: ComplianceRule[]) {
    acted();
    setRules(v);
  }
  function filterSearch(v: string) {
    acted();
    setTyped(v);
  }
  // the filter bar's clear all, which then gives the focus to the search
  function clearAll() {
    filterKind(CLEARED_FILTER.kind);
    filterRules(CLEARED_FILTER.rules);
    filterSearch(CLEARED_FILTER.search);
  }
  // clear filters of the empty state no match, which goes with the
  // filters: the search takes the focus first
  function clearFilters() {
    filters.current?.querySelector<HTMLInputElement>('input')?.focus();
    clearAll();
  }

  const head = (
    <header className="kat__wl-head">
      <Heading level={2} id="rules-title">
        rules
      </Heading>
    </header>
  );

  if (!report) {
    if (error) {
      const why = loadFailure(error);
      return (
        <section className="kat__rules" aria-labelledby="rules-title">
          {head}
          <EmptyState
            illustration={why.retry ? 'error' : 'unknown'}
            headingLevel={3}
            title={why.title}
            description={why.reason || undefined}
            details={why.detail || undefined}
            actions={
              why.retry ? (
                <Button size="sm" leading={<RefreshCw size={14} />} onClick={refresh}>
                  try again
                </Button>
              ) : undefined
            }
          />
        </section>
      );
    }
    return (
      <section className="kat__rules" aria-labelledby="rules-title">
        {head}
        <div className="kat__state">
          <Spinner /> <Text variant="muted">loading rules…</Text>
        </div>
      </section>
    );
  }

  const matching = report.matching.titles;
  // what "select all" ticks and queues: the matches the queue would take
  const queueable = report.queueable.titles;
  const count = selectedCount(sel, queueable);
  const hidden = hiddenCount(sel, rows, filter);
  // the selection's other facts, beside its count: drawn when there is one
  const sideFacts = [...hiddenFacts(count, hidden), ...leftFacts(leftCount(sel))];
  // the check has looked at a title, of the filter's or another
  const ever = everChecked(report, all.data?.libraryCompliance.checkedTitles, filter);
  const empty = emptyState(report, filter, ever);
  const facts = checkFactsNow(
    report.evaluating,
    report.evaluatedAt ?? all.data?.libraryCompliance.evaluatedAt ?? null,
    all.data?.libraryCompliance.checkedTitles,
    all.data?.libraryCompliance.matching.titles,
  );

  const settings = report.processing;
  const fingerprint = report.queueable.fingerprint ?? '';
  const open = (p: Omit<Processing, 'settings' | 'fingerprint'>) => {
    // the dialog's banner and the page's: the failure of an earlier send that
    // was left stays on no page behind the dialog opened again
    dialog.clear();
    pageSink.clear();
    setProcessing({ ...p, settings, fingerprint });
  };
  function processSelection() {
    if (!report) return;
    if (sel.mode === 'matching') {
      open({ scope: matchingScope(report.queueable), items: [], matching: filter, bulk: true });
      return;
    }
    open({ scope: rowsScope(sel.rows), items: sel.rows.map((r) => r.itemId), matching: null, bulk: true });
  }

  const num = (s: string, title?: string) => (
    <span className="kat__num" title={title}>
      {s}
    </span>
  );
  // each column's cell; the columns themselves, how they sort (on the
  // server) and which move under the title on a narrow table, are
  // RESULT_COLUMNS'. A cell with nothing to say is empty, so a column moved
  // under the title doesn't show its label alone.
  const cells: Record<string, (r: ComplianceRow) => ReactNode> = {
    TITLE: (r) => {
      const full = rowTitle(r);
      const name = rowName(r);
      return (
        <div className="kat__titlecell">
          <a className="kat__cell-title" href={catalogItemHref(BASE_NOSLASH, r.itemId)} title={full !== name ? full : undefined}>
            {name}
          </a>
          {rowPlace(r) && <span className="kat__place">{rowPlace(r)}</span>}
        </div>
      );
    },
    resolution: (r) => num(r.resolution?.trim() || '—'),
    codec: (r) => <span className="kat__nowrap">{r.videoCodec?.trim() || '—'}</span>,
    VIDEO_BITRATE: (r) => num(bitrateText(r), r.videoBitrateEstimated ? 'Worked out from the size and the duration' : undefined),
    cap: (r) => num(fmtBitrate(r.bitrateCap)),
    ORIGINAL_SIZE: (r) => num(sizeText(r.originalBytes)),
    PACKAGE_SIZE: (r) => num(sizeText(r.packageBytes)),
    after: (r) => num(isBlocked(r) ? '—' : sizeText(r.estimatedBytes)),
    SAVING: (r) => num(isBlocked(r) ? '—' : signedSizeText(savingBytes(r))),
    audio: (r) => {
      const lines = audioLines(r.packageAudio);
      if (!lines.length) return null;
      return (
        <span className="kat__audio" title={r.originalAudio?.trim() ? `original: ${r.originalAudio.trim()}` : undefined}>
          {lines.map((line, i) => (
            <span key={i}>{line}</span>
          ))}
        </span>
      );
    },
    rules: (r) => {
      const tags = [...new Set(inRuleOrder(r.findings).map((f) => f.rule))];
      if (!tags.length) return null;
      return (
        <span className="kat__tags">
          {tags.map((rule) => (
            <Badge key={rule}>{ruleTag(rule)}</Badge>
          ))}
        </span>
      );
    },
    outcome: (r) => {
      const tag = outcomeTag(r);
      return tag ? <span className={`kat__nowrap${isBlocked(r) ? ' kat__blocked' : ''}`}>{tag}</span> : null;
    },
    status: (r) => {
      const s = rowStatus(r.queue);
      return s ? <Status {...s} /> : null;
    },
    // the row's actions in its menu, the design system's action menu
    action: (r) => (
      <ActionMenu
        size="sm"
        label={rowControlNames(r).menu}
        disabled={!canProcess(r)}
        items={[
          {
            id: 'process',
            label: 'process again',
            icon: <FileVideo size={13} />,
            onSelect: () => open({ scope: rowsScope([r]), items: [r.itemId], matching: null, bulk: false }),
          },
        ]}
      />
    ),
  };
  // estimates: the mark once, in the header
  const headers: Record<string, ReactNode> = {
    after: ESTIMATE.after,
    SAVING: <span title={`package − ${ESTIMATE.after}`}>{ESTIMATE.saving}</span>,
  };
  const cols: DataTableColumn<ComplianceRow>[] = RESULT_COLUMNS.map((c) => ({ ...c, header: headers[c.id] ?? c.header, cell: cells[c.id] }));
  const table = resultsTable(sel, rows, order);

  const notJudged = notJudgedBanner(report.notEvaluated);
  const queue = queueFacts(report.queue);
  const summary = checkedSummary(report.summary);
  const note = summaryNote(summary, unestimated);
  const scope = scopeFacts(filter.kind, filter.search);
  const banners = [
    notJudged ? (
      <Banner
        key="unchecked"
        state="warning"
        details={notJudged.details.map((line) => (
          <span key={line} className="kat__line">
            {line}
          </span>
        ))}
      >
        <Facts items={[notJudged.fact]} aria-label={notJudged.fact.name} />
      </Banner>
    ) : null,
    (problem ?? stale) ? (
      <Banner
        key="problem"
        state={(problem ?? stale)!.state}
        details={
          (problem ?? stale)!.facts ? (
            <Facts items={(problem ?? stale)!.facts!} aria-label={`${(problem ?? stale)!.text}, details`} />
          ) : (
            (problem ?? stale)!.detail || undefined
          )
        }
        onDismiss={problem ? () => setProblem(null) : undefined}
        actions={
          problem ? undefined : (
            <Button variant="ghost" size="sm" leading={<RefreshCw size={14} />} onClick={refresh}>
              try again
            </Button>
          )
        }
      >
        {(problem ?? stale)!.text}
      </Banner>
    ) : null,
  ];

  return (
    <section className="kat__rules" aria-labelledby="rules-title">
      {head}
      {/* a way past the check, the summary and the filters to the titles' table */}
      <SkipLink to={TITLES_ID}>{ROW_WORDS.skipToTitles}</SkipLink>
      <CheckLine
        report={report}
        ever={ever}
        facts={facts}
        checking={checking}
        onCheck={() => void checkAgain()}
      />
      {banners}

      {/* until the check has looked at a title, the not-checked state alone:
          no summary, rules in force or filters */}
      {ever && summary.length > 0 && (
        <div className="kat__summary">
          <div className="kat__summary-head">
            <h3 className="kat__h3">by rule</h3>
            {scope.length > 0 && <Facts className="kat__facts-row kat__scope" items={scope} aria-label="by rule, scope" />}
          </div>
          <ScrollEdges>
            <SummaryTable
              summary={summary}
              rules={rules}
              describedBy={note.length > 0 ? 'rules-summary-note' : undefined}
              onPick={(rule) => filterRules(pickRule(rules, rule))}
            />
          </ScrollEdges>
          {/* the titles its packages now and after leave out */}
          {note.length > 0 && (
            <div id="rules-summary-note" className="kat__summary-note">
              <Facts items={note} aria-label={WITHOUT_ESTIMATE} />
            </div>
          )}
          <Facts
            className="kat__facts-row"
            aria-label="queue"
            items={queue.map((f) => ({
              name: f.name,
              value: <span className={f.state ? `kat__count--${f.state}` : undefined}>{f.count}</span>,
            }))}
          />
        </div>
      )}

      {ever && <RulesPanel report={report} />}

      {/* the filters and the table take more of the screen than the column
          above them, where there is more; the not-checked state alone keeps
          to the column */}
      <div className={ever ? 'kat__wide' : undefined}>
        {ever && (
          <FilterBar
            ref={filters}
            className="kat__filterbar"
            search={{ value: typed, onChange: filterSearch, placeholder: 'search titles', label: 'search' }}
            filters={[
              { type: 'select', id: 'kind', label: 'kind', value: kind, onChange: (v) => filterKind(v as ComplianceKind | ''), options: KIND_OPTIONS },
              {
                type: 'multiselect',
                id: 'rules',
                label: 'rules',
                value: rules,
                onChange: (v) => filterRules(inRuleOrder(v as ComplianceRule[])),
                options: checked.map((rule) => ({ value: rule, label: ruleTag(rule) })),
              },
            ]}
            onClearAll={clearAll}
            resultCount={countText(matching, all.data?.libraryCompliance.matching.titles, isFiltering(filter))}
          />
        )}

        {rows.length === 0 ? (
          // the titles' place with no title in it: the skip link leads here
          // too, and stays, with the focus, when a read empties the list
          <div id={ever ? TITLES_ID : undefined} role="group" aria-label="titles">
            {/* not while the titles of a filter changed are on their way */}
            {empty && loading !== 'first' && (
              <EmptyState
                illustration={EMPTY_PICTURE[empty.kind]}
                headingLevel={3}
                title={empty.title}
                description={empty.text ?? undefined}
                actions={
                  empty.kind === 'nomatch' ? (
                    <Button variant="ghost" size="sm" onClick={clearFilters}>
                      clear filters
                    </Button>
                  ) : empty.kind === 'unknown' ? (
                    <Button size="sm" variant="primary" leading={<RefreshCw size={14} />} loading={checking} onClick={() => void checkAgain()}>
                      check the titles
                    </Button>
                  ) : undefined
                }
              />
            )}
          </div>
        ) : (
          <>
            <SelectionToolbar
              ref={toolbar}
              className="kat__seltool"
              style={{ top: 0 }}
              label="titles"
              heading={titlesOf(kind, matching)}
              selectedCount={count}
              formatSelected={selectionText}
              onClearSelection={() => {
                dispatch({ type: 'clear' });
                toolbar.current?.focus();
              }}
              // not while a check runs: the titles that match may change under it
              selectAll={
                offersMatching(sel, rows, queueable) && !report.evaluating
                  ? {
                      label: `select all ${fmtCount(queueable)} matching`,
                      onSelect: () => {
                        dispatch({ type: 'matching', key });
                        toolbar.current?.focus();
                      },
                    }
                  : null
              }
              primaryAction={(n) => (n ? { label: processLabel(n), icon: <FileVideo size={13} />, onSelect: processSelection } : null)}
            >
              {/* the selection's second fact, beside its count: the ticked titles the filters hide */}
              {sideFacts.length > 0 && <Facts className="kat__nowrap" items={sideFacts} aria-label="selection" />}
              {/* the view's quiet action, in its toolbar */}
              <Button variant="ghost" size="sm" leading={<Download size={14} />} loading={saving} disabled={matching === 0} onClick={() => void saveCsv()}>
                download <KeepCase>CSV</KeepCase>
              </Button>
            </SelectionToolbar>
            <ScrollEdges sticky>
              <div className="kat__scrollbox" id={TITLES_ID}>
                <DataTable<ComplianceRow>
                  className="kat__results"
                  aria-label="titles"
                  columns={cols}
                  rows={rows}
                  rowKey={(r) => r.itemId}
                  dense
                  popinBelow={resultsPopin(wide)}
                  stickyHeader={false}
                  loading={loading === 'first'}
                  {...table}
                  onSortChange={(s) => setOrder((o) => orderOf(s, o))}
                  selectable
                  onSelectionChange={(next) => dispatch({ type: 'table', next, loaded: rows })}
                  rowDetails={(r) => <RowDetails row={r} />}
                  hasRowDetails={(r) => rowDetails(r).length > 0}
                />
              </div>
            </ScrollEdges>
            {rows.length < matching && (
              <div className="kat__more">
                <Text variant="dim">
                  {fmtCount(rows.length)} of {fmtCount(matching)} shown
                </Text>
                {report.nextCursor && (
                  <Button size="sm" loading={loading === 'more'} onClick={more}>
                    show more
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {processing && (
        <ProcessDialog processing={processing} onClose={close} busy={dialog.busy} banner={dialog.banner} onSend={() => sendQueue(processing)} />
      )}
    </section>
  );
}

// CheckLine is the check: when it ran, how many titles it checked and how
// many break a rule, each a name and its value, or that it runs, with "check again".
// Nothing while no title was ever checked (ever): the empty state says it.
// The time is of the report's titles, else of every title, while none is of
// the filter's kind and search.
function CheckLine({
  report,
  ever,
  facts,
  checking,
  onCheck,
}: {
  report: ComplianceReport;
  ever: boolean;
  facts: Fact[];
  checking: boolean;
  onCheck: () => void;
}) {
  const state = checkState(report, ever);
  if (state === 'never') return null;
  return (
    <div className="kat__checkline">
      <CheckFacts items={facts} />
      <Button variant="ghost" size="sm" leading={<RefreshCw size={14} />} loading={checking} disabled={state === 'checking'} onClick={onCheck}>
        check again
      </Button>
    </div>
  );
}

// RulesPanel is the rules each worker reported.
function RulesPanel({ report }: { report: ComplianceReport }) {
  return (
    <Card>
      <div className="kat__workers">
        <WorkerBlock slot="transcoder" w={report.rules.transcoder} />
        <WorkerBlock slot="packager" w={report.rules.packager} />
      </div>
    </Card>
  );
}

// WorkerBlock is what one worker reported of its rules, each setting by the
// worker's own label and in its words, the raw config under details, and
// when it reported; or that it never did.
function WorkerBlock({ slot, w }: { slot: string; w: WorkerRules | null }) {
  return (
    <div className="kat__worker">
      <div className="kat__worker-head">
        <h3 className="kat__h3">{w ? workerName(slot, w) : slot}</h3>
        {w?.version && <span className="kat__mono kat__muted">{w.version}</span>}
        {w ? <Facts aria-label={`${workerName(slot, w)}, reported`} items={[{ name: 'reported', value: fmtTime(w.reportedAt) }]} /> : <Status state="warning" text="not reported" stateLabel={false} />}
      </div>
      {w &&
        (w.rules.length ? (
          <Facts
            className="kat__settings"
            aria-label={`${workerName(slot, w)}, rules`}
            items={w.rules.map((r) => ({
              id: r.key,
              name: r.label,
              value: (
                <>
                  {r.value}
                  {r.detail?.trim() && <Details detail={r.detail.trim()} of={r.label} />}
                </>
              ),
            }))}
          />
        ) : (
          <Nothing title={EMPTY.rules} headingLevel={4} />
        ))}
    </div>
  );
}

// SummaryTable is how many titles break each rule the check holds them
// against (checkedSummary), by its tag, and their packages now and estimated
// after; a rule lists its titles alone, and again every rule's. describedBy:
// the line under it, of the titles with no estimate.
function SummaryTable({
  summary,
  rules,
  describedBy,
  onPick,
}: {
  summary: ComplianceSummary[];
  rules: ComplianceRule[];
  describedBy?: string;
  onPick: (rule: ComplianceRule) => void;
}) {
  // now and after drop under the rule as the table narrows (BY_RULE_POPIN)
  const cols: DataTableColumn<ComplianceSummary>[] = [
    {
      id: 'rule',
      header: 'rule',
      importance: 'high',
      // pressed, the titles are narrowed to this rule: the button's own
      // surface says so
      cell: (s) => {
        const on = isOnlyRule(rules, s.rule);
        return (
          <Button size="sm" variant={on ? 'default' : 'ghost'} className="kat__rulebtn" aria-pressed={on} onClick={() => onPick(s.rule)}>
            {ruleTag(s.rule)}
          </Button>
        );
      },
    },
    { id: 'titles', header: 'titles', align: 'right', importance: 'high', cell: (s) => <NumberCell value={s.titles} /> },
    { id: 'packageBytes', header: 'now', align: 'right', importance: 'medium', cell: (s) => <span className="kat__num">{sizeText(s.packageBytes)}</span> },
    {
      id: 'estimatedBytes',
      header: ESTIMATE.after,
      popinLabel: ESTIMATE.after,
      align: 'right',
      importance: 'low',
      cell: (s) => <span className="kat__num">{sizeText(s.estimatedBytes)}</span>,
    },
  ];
  return (
    <DataTable
      columns={cols}
      rows={inRuleOrder(summary)}
      rowKey={(s) => s.rule}
      dense
      popinBelow={BY_RULE_POPIN}
      aria-label="titles by rule"
      aria-describedby={describedBy}
    />
  );
}

// the empty state's picture for each kind of empty
const EMPTY_PICTURE: Record<'unknown' | 'nomatch' | 'done', Illustration> = { unknown: 'unknown', nomatch: 'search', done: 'done' };

// RowDetails is what a row's columns don't say, in the table's details under
// the row: each finding in katalog-manager's words with its technical part,
// why processing it again can't help, the queue's reason and technical part
// and the original's audio, each a name and its value.
function RowDetails({ row }: { row: ComplianceRow }) {
  const items = rowDetails(row).map((l, i) => ({
    id: `${l.label}/${i}`,
    name: l.label,
    value: (
      <span className="kat__detail-value">
        {l.text && <span>{l.text}</span>}
        {l.detail && <code>{l.detail}</code>}
      </span>
    ),
  }));
  return <Facts items={items} aria-label={`details: ${rowTitle(row)}`} />;
}

// ScrollEdges holds a table that scrolls sideways where it is wider than the
// screen, and fades the edge it goes on past, so people see there is more;
// with sticky first columns, the fade on the left is the title column's
// edge. It hands its width down (--kat-visible), for what stays in view.
function ScrollEdges({ children, sticky = false }: { children: ReactNode; sticky?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState<'' | 'left' | 'right' | 'both'>('');
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('.kat__scrollbox, .nc-table__scroll');
    if (!el) return;
    const update = () => {
      const left = el.scrollLeft > 1;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setMore(left && right ? 'both' : left ? 'left' : right ? 'right' : '');
      box.current?.style.setProperty('--kat-visible', `${el.clientWidth}px`);
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener('scroll', update);
      ro?.disconnect();
    };
  }, []);
  return (
    <div ref={box} className={`kat__hscroll${sticky ? ' kat__hscroll--sticky' : ''}`} data-more={more || undefined}>
      {children}
    </div>
  );
}

// Details is the technical part of something, one click away: an error, a
// tool's output, raw config. of names what it belongs to for a screen
// reader, where there are several.
function Details({ detail, of }: { detail: string; of?: string }) {
  return (
    <details className="kat__details">
      <summary>
        details{of && <span className="nc-sr-only">: {of}</span>}
      </summary>
      <code>{detail}</code>
    </details>
  );
}

// ProcessDialog asks before titles go to the re-encode queue, the same for
// one title and for many: its title the button's words, what processing them
// again does as this installation is set (the queue's pace and window, what
// becomes of the original: the danger button where it is deleted), and
// their packages now and estimated after.
function ProcessDialog({
  processing,
  onClose,
  busy,
  banner,
  onSend,
}: {
  processing: Processing;
  onClose: () => void;
  // the send is the view's (a dialog left and opened again shows it under
  // way): its busy flag, the failure in the dialog and the button's action
  busy: boolean;
  banner: ReactNode;
  onSend: () => void;
}) {
  const label = processLabel(processing.scope.titles);
  const facts = confirmFacts(processing.scope);

  return (
    <Modal
      open
      onClose={onClose}
      title={label}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            cancel
          </Button>
          <Button
            variant={deletesOriginals(processing.settings) ? 'danger' : 'primary'}
            size="sm"
            leading={<FileVideo size={13} />}
            loading={busy}
            onClick={onSend}
          >
            {label}
          </Button>
        </>
      }
    >
      <div className="kat__form">
        {banner}
        <p className="kat__confirm-body">{confirmBody(processing.scope.titles, processing.settings)}</p>
        {facts.length > 0 && (
          <Facts aria-label="processing" items={facts.map((f) => ({ id: f.label, name: f.label, value: <span className="kat__mono">{f.value}</span> }))} />
        )}
      </div>
    </Modal>
  );
}
