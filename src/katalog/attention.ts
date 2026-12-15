// The view needs attention (section What needs attention): what it reads from
// katalog-manager, with the operations the views processing and rules read,
// and what it shows of it. Pure, so npm test runs it under node.

import { checkedSummary, inRuleOrder, ruleTag, type ComplianceSummary } from './compliance.ts';
import { failedTitle, stepLabel } from './processing.ts';

// How many failed steps stand in the view; the rest are under processing.
export const FAILED_SHOWN = 10;

// How often the side navigation's count is read again, and the app's
// opening view's counts are read: when the app opens, then every minute.
export const COUNT_EVERY_MS = 60_000;

// The counts alone: the failed steps, and the titles that break a rule of
// every kind, whatever a filter.
export const COUNTS_Q = `query AttentionCounts {
  processingOverview(limit: 1) { failedTotal }
  libraryCompliance(first: 0) { matching { titles } }
}`;

export interface Counts {
  // null: it couldn't be read
  failed: number | null;
  breaking: number | null;
}

// countsOf is what an answer of COUNTS_Q says, each count apart: a part the
// answer lacks couldn't be read.
export function countsOf(d: { processingOverview?: { failedTotal?: number | null } | null; libraryCompliance?: { matching?: { titles?: number | null } | null } | null } | null | undefined): Counts {
  const failed = d?.processingOverview?.failedTotal;
  const breaking = d?.libraryCompliance?.matching?.titles;
  return { failed: typeof failed === 'number' ? failed : null, breaking: typeof breaking === 'number' ? breaking : null };
}

// latestFailed is the failed steps the view lists: the latest first, by when
// they failed (one with no time last), the first FAILED_SHOWN.
export function latestFailed<T extends { failedAt: string | null }>(failed: readonly T[], n = FAILED_SHOWN): T[] {
  const at = (s: string | null) => {
    const t = s ? Date.parse(s) : NaN;
    return Number.isNaN(t) ? -Infinity : t;
  };
  return [...failed].sort((a, b) => at(b.failedAt) - at(a.failedAt)).slice(0, n);
}

// nothingToFix is true once both parts have come and neither holds anything:
// no step failed, and every title keeps the rules.
export function nothingToFix(failed: number | null | undefined, breaking: number | null | undefined): boolean {
  return failed === 0 && breaking === 0;
}

// What the rules view is handed when a rule of needs attention is pressed:
// that rule's filter set (the rules view reads it as it opens).
export interface RulesHandOver {
  rules: string[];
}

export function rulesHandOver(rule: string): RulesHandOver {
  return { rules: [rule] };
}

// handedRules is the rules a press in needs attention handed the rules view,
// none otherwise.
export function handedRules(state: unknown): string[] | null {
  const rules = (state as Partial<RulesHandOver> | null)?.rules;
  return Array.isArray(rules) && rules.every((r) => typeof r === 'string') ? rules : null;
}

// retryLabel is what a retry button is called to a screen reader: the visible
// word first, then the step and the title it retries, "retry transcode,
// Dunmarch".
export function retryLabel(f: { step: string; itemTitle: string; seriesTitle?: string | null; seasonNumber?: number | null; episodeNumber?: number | null }): string {
  return `retry ${stepLabel(f.step)}, ${failedTitle(f)}`;
}

// checkFinished is true when a check has run since the view last saw one: a
// time seen before (undefined: none seen yet) that differs from the time now.
// The counts of the check's line, and the navigation's count, are read again.
export function checkFinished(seen: string | null | undefined, now: string | null | undefined): boolean {
  return seen !== undefined && now !== undefined && seen !== now;
}

// retryStepLabel is a retry button's name where the title is the page's own
// (a title's steps): "retry Transcode".
export function retryStepLabel(step: string): string {
  return `retry ${stepLabel(step)}`;
}

// What an automatic retry is, in one term of a fixed list: waiting (the next
// try is in the future), due (it has come), none left (every attempt is
// used), not planned. The next try itself is a date in its own column.
export const RETRY_TERMS = ['waiting', 'due', 'none left', 'not planned'] as const;

export function retryTerm(
  s: { failures: number; nextRetryAt: string | null },
  maxAttempts: number | null | undefined,
  now: number,
): { state: 'information' | 'neutral'; text: (typeof RETRY_TERMS)[number] } {
  if (s.nextRetryAt) {
    const at = Date.parse(s.nextRetryAt);
    return { state: 'information', text: Number.isNaN(at) || at > now ? 'waiting' : 'due' };
  }
  return { state: 'neutral', text: maxAttempts && s.failures >= maxAttempts ? 'none left' : 'not planned' };
}

// One row of the rules' table: the rule's name and its count of titles.
export interface RuleRow {
  rule: string;
  name: string;
  titles: number;
}

// ruleRows is the rules the check holds the titles against, in the rules
// view's order, each with its count: a rule no title breaks stays with "0".
export function ruleRows(summary: readonly ComplianceSummary[]): RuleRow[] {
  return inRuleOrder(checkedSummary(summary)).map((s) => ({ rule: s.rule, name: ruleTag(s.rule), titles: s.titles }));
}
