// How a view says where it stands and what an action did (sections The
// design system's parts, and the console's own, and States): a toast says
// what an action did and leaves by itself; a banner says what could not be
// done, with the technical part under details, and stays until it is
// dismissed; a view that couldn't load says so in the design system's empty
// state, with the reason by its cause. Pure, so npm test runs it under node.

import { FAILURE_FACTS, REASONS, couldnt, type Reason } from './words.ts';

export interface Problem {
  // a few fixed words: what could not be done
  text: string;
  // the technical part, as it came, under details
  details: string | null;
  // or names and their values, under details (a partly done action's counts)
  facts?: readonly { name: string; value: string }[];
  // error, unless the action was done in part
  state?: 'error' | 'warning';
}

export interface Shown {
  // the toast's words, where the action did what it was asked
  toast: string | null;
  // the banner, where it couldn't
  banner: Problem | null;
}

// shownOf is where an action's answer goes: done, a toast; not done, a
// banner, in place of the one before.
export function shownOf(done: boolean, text: string, details: string | null = null): Shown {
  return done ? { toast: text, banner: null } : { toast: null, banner: { text, details } };
}

// What an action reports to: useOutcome's show, fail and clear.
export interface Sink {
  show: (done: boolean, text: string, details?: string | null) => void;
  fail: (e: unknown, asked?: string | null) => void;
  clear: () => void;
}

// attempt runs an action and says where it stands, the one way for every
// view: a done answer is a toast; an answer that isn't done, or an action
// that threw, is the banner with the sentence asked ("couldn’t retry
// Transcode") and the server's words under details. True where it was done.
export async function attempt(sink: Sink, asked: string, run: () => Promise<{ done: boolean; text: string; details?: string | null }>): Promise<boolean> {
  sink.clear();
  try {
    const a = await run();
    if (a.done) sink.show(true, a.text);
    else sink.show(false, asked, a.details ?? null);
    return a.done;
  } catch (e) {
    sink.fail(e, asked);
    return false;
  }
}

// A dialog that can be left while its send runs: where it is no longer open
// when the send fails, the failure goes to the page's own sink, so it is
// shown somewhere.
export interface Away {
  open: () => boolean;
  page: Sink;
}

// submit runs a dialog's send with attempt, and calls close only where it was
// done: a failed send leaves the dialog open, every field as typed, and its
// banner is the dialog's own (or the page's, where the dialog was left
// meanwhile: away). True where it was done.
export async function submit(
  sink: Sink,
  asked: string,
  run: () => Promise<{ done: boolean; text: string; details?: string | null }>,
  close: () => void,
  away?: Away,
): Promise<boolean> {
  const where = (): Sink => (away && !away.open() ? away.page : sink);
  const routed: Sink = away
    ? { clear: () => sink.clear(), show: (d, t, x) => (d ? sink : where()).show(d, t, x), fail: (e, a) => where().fail(e, a) }
    : sink;
  const done = await attempt(routed, asked, run);
  if (done) close();
  return done;
}

// failureText is the words of an action that failed on its way: what the
// server or the network said.
export function failureText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// failedAs is the banner of an action that failed on its way: the sentence
// of what was asked ("couldn’t start the scan"), and under details the
// cause as a term of REASONS with the server's or network's own words; without
// a sentence, those words.
export function failedAs(asked: string | null, e: unknown): Problem {
  const said = failureText(e);
  return asked ? { text: asked, details: null, facts: causeFacts(said) } : { text: said, details: null };
}

// reasonOf is why a read or an action failed, by its cause: one term of
// REASONS (no answer, the server's problem, a busy server, a request it
// didn't take, not allowed, not found), and the server's own words for
// details.
export function reasonOf(message: string): { reason: Reason; details: string; allowed: boolean } {
  const http = /^katalog-manager (\d{3})$/.exec(message.trim());
  if (http) {
    const status = Number(http[1]);
    const details = `HTTP ${status}`;
    if (status === 403) return { reason: REASONS.notAllowed, details, allowed: false };
    if (status === 404) return { reason: REASONS.notFound, details, allowed: true };
    if (status === 408) return { reason: REASONS.unreachable, details, allowed: true };
    if (status === 429) return { reason: REASONS.busy, details, allowed: true };
    if (status >= 500) return { reason: REASONS.problem, details, allowed: true };
    return { reason: REASONS.rejected, details, allowed: true };
  }
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
    return { reason: REASONS.unreachable, details: message, allowed: true };
  }
  if (/Cannot query field|Unknown (type|argument)/.test(message)) {
    return { reason: REASONS.rejected, details: message, allowed: true };
  }
  return { reason: REASONS.problem, details: message, allowed: true };
}

// causeFacts is what stands under a failure's details, as names and values:
// the cause (a term of REASONS) and the server's own words, if any.
export function causeFacts(message: string): { name: string; value: string }[] {
  const r = reasonOf(message);
  return [
    { name: FAILURE_FACTS.cause, value: r.reason },
    ...(r.details.trim() ? [{ name: FAILURE_FACTS.details, value: r.details }] : []),
  ];
}

// couldntLoad is the empty state of a view that couldn't load (what: "the
// scans"): its title, the reason and the details; "you don't have access to
// this" where the server refused the admin.
export function couldntLoad(what: string, message: string): { title: string; reason: string; details: string } {
  const r = reasonOf(message);
  return r.allowed
    ? { title: couldnt('load', what), reason: r.reason, details: r.details }
    : { title: 'you don’t have access to this', reason: '', details: r.details };
}
