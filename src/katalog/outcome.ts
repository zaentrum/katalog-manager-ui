// How a view says where it stands and what an action did (sections The
// design system's parts, and the console's own, and States): a toast says
// what an action did and leaves by itself; a banner says what could not be
// done, with the technical part under details, and stays until it is
// dismissed; a view that couldn't load says so in the design system's empty
// state, with the reason by its cause. Pure, so npm test runs it under node.

import { NO_ANSWER, codeOf } from '../lib/errors.ts';
import { deletionFacts, deletionNotice, type DeleteFiles, type DeleteResult, type DeletionNotice } from './deletion.ts';
import { CHANGED_SINCE, removedOf } from './removal.ts';
import { DELETED_FACTS, FAILURE_FACTS, REASONS, REMOVAL_WORDS, TOASTS, couldnt, type Answer, type Reason } from './words.ts';

export interface Problem {
  // a few fixed words: what could not be done
  text: string;
  // the technical part, as it came, under details
  details: string | null;
  // or names and their values, under details (a partly done action's counts)
  facts?: readonly { name: string; value: string }[];
  // error, unless the action was done in part (warning) or done with facts to say (success)
  state?: 'error' | 'warning' | 'success';
}

export type Fact = { name: string; value: string };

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
  // also: facts the failure carries under details after its cause (the title
  // a failure on another page is about)
  fail: (e: unknown, asked?: string | null, also?: readonly Fact[]) => void;
  clear: () => void;
  // an action done in part: the warning banner, its counts under details
  // (state success: an action done, with facts to say, in the same form)
  partly?: (text: string, facts: readonly { name: string; value: string }[], state?: 'warning' | 'success') => void;
}

// attempt runs an action and says where it stands, the one way for every
// view: a done answer is a toast (none where its text is empty, and a
// warning banner where it was done in part); an answer that isn't done, or an
// action that threw, is the banner with the sentence asked ("couldn’t retry
// Transcode") and the server's words under details. True where it was done.
export async function attempt(sink: Sink, asked: string, run: () => Promise<Answer>): Promise<boolean> {
  sink.clear();
  try {
    const a = await run();
    if (a.done) {
      if (a.partly) {
        if (sink.partly) sink.partly(a.partly.text, a.partly.facts);
        else sink.show(false, a.partly.text);
      } else if (a.text) sink.show(true, a.text);
    } else if (!a.quiet) sink.show(false, asked, a.details ?? null);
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
  // what a failure shown on the page says besides its cause (not the one in
  // a dialog, which is about its own title already), read when it comes
  also?: () => readonly Fact[] | undefined;
  // what the send did once it was done after its limit: the page's data is
  // read again (no outcome, no close). true: the dialog shows the answer
  // itself and stays open
  late?: () => boolean | void;
  // where this is set, a refusal that came after the limit (the server names
  // it by a code) is said all the same; called before it is shown
  lost?: () => void;
  // the dialog of the same send in any view that is there now, open or not
  visitor?: () => Follower | null;
  // the dialog of the same send in a view entered again, where it is open
  // now: it gets what this dialog would have shown, and closes where the
  // send was done
  follower?: () => Follower | null;
}

// A dialog open in a view that was entered again while its send ran: where
// the send's answer is shown, and what it does once the send was done (close,
// and read again what the first visit would have).
export interface Follower {
  sink: Sink;
  landed: () => void;
}

// sinkFor is where a dialog's failure is shown: in the dialog while it is
// open, on the page once it has been left. The one choice, for every dialog.
export function sinkFor(open: boolean, dialog: Sink, page: Sink): Sink {
  return open ? dialog : page;
}

// pageFor is the page a left dialog reports to: its view's, or, where the
// view was left too, the sink that lives above the views (the layout's), so a
// failure is never reported to a page that is gone.
export function pageFor(mounted: boolean, page: Sink, above: Sink | null): Sink {
  return mounted || !above ? page : above;
}

// A dialog as the gates see it: what it sends, whether it is open in a view
// that is there, and where an answer of that send goes in it.
export interface Peer {
  sendKey(): string;
  here(): boolean;
  receiver(): Follower | null;
}

// SEND_LIMIT_MS is how long a dialog's send may wait for its answer: after
// it the action is free again and the failure is "server not reachable".
export const SEND_LIMIT_MS = 30_000;

// limited is run with a limit: past ms it rejects as a request that got no
// answer (reasonOf reads it as unreachable). An answer that comes later is
// not shown: a late success goes to late (the request is not aborted, so the
// server may have done the action), a late failure to lost, else dropped.
export function limited<T>(run: () => Promise<T>, ms: number = SEND_LIMIT_MS, late?: (v: T) => void, lost?: (e: unknown) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let over = false;
    const timer = setTimeout(() => {
      over = true;
      reject(new Error(NO_ANSWER));
    }, ms);
    // no one awaits what comes late: a throw here would go unhandled
    const after = (take: () => void) => {
      try {
        take();
      } catch (e) {
        console.error(e);
      }
    };
    run().then(
      (v) => {
        if (over) return after(() => late?.(v));
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        if (over) return after(() => lost?.(e));
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

// Signal tells whoever listens that something happened (the catalog list
// reads again after a title was deleted elsewhere).
export class Signal {
  private readonly listeners = new Set<() => void>();
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  fire(): void {
    this.listeners.forEach((l) => l());
  }
}

// a title was deleted while the admin was not on its page
export const titleDeleted = new Signal();

// SendGates holds the sends under way, by what is sent (the action and its
// target, as a key): it lives above the views, so a view left and entered
// again meets the gate of the send its first visit started, and a key frees
// itself when its send ends.
export class SendGates {
  private readonly held = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private readonly peers = new Set<Peer>();

  busy(key: string): boolean {
    return this.held.has(key);
  }

  // the dialogs of the views that are there (DialogSend joins and leaves)
  join(peer: Peer): void {
    this.peers.add(peer);
  }
  leave(peer: Peer): void {
    this.peers.delete(peer);
  }

  // the dialog of another visit to the view of key, where it is open now
  follower(key: string, except: Peer): Follower | null {
    for (const p of this.peers) {
      if (p !== except && p.sendKey() === key && p.here()) return p.receiver();
    }
    return null;
  }

  // any dialog of another visit with the key of this send, open or not
  visitor(key: string, except: Peer): Follower | null {
    for (const p of this.peers) {
      if (p !== except && p.sendKey() === key) return p.receiver();
    }
    return null;
  }

  // how many dialogs are joined: none once their views were left
  get joined(): number {
    return this.peers.size;
  }

  // for useSyncExternalStore: called when any key is taken or freed
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  // run through the gate of key: sent is false, and run never called, where
  // a send of that key is under way
  async through<T>(key: string, run: () => Promise<T>): Promise<{ sent: false } | { sent: true; value: T }> {
    if (this.held.has(key)) return { sent: false };
    this.held.add(key);
    this.listeners.forEach((l) => l());
    try {
      return { sent: true, value: await run() };
    } finally {
      this.held.delete(key);
      this.listeners.forEach((l) => l());
    }
  }
}

// the console's gates: one set for every view
export const sendGates = new SendGates();

// goesToList is whether a finished delete takes the admin to the list: only
// where the admin is still on the page the delete was sent from.
export function goesToList(startedOn: string, now: string): boolean {
  return startedOn === now;
}

// afterDelete is what a delete of the title's page does once it was done:
// close the dialog, and take the admin to the list only where the admin is
// still on the page the delete was sent from (startedOn), read when the
// answer comes (here).
export function afterDelete(
  startedOn: string,
  here: () => string,
  act: {
    close: () => void;
    toList: (state: { deleted: DeletionNotice }) => void;
    listChanged?: () => void;
    show?: (notice: DeletionNotice, result: DeleteResult) => void;
  },
): typeof act & { stillHere: () => boolean } {
  return { ...act, stillHere: () => goesToList(startedOn, here()) };
}

// submit runs a dialog's send with attempt, and calls close only where it was
// done: a failed send leaves the dialog open, every field as typed, and its
// banner is the dialog's own (or the page's, where the dialog was left
// meanwhile: away). A send done in part is the page's warning, the dialog
// closed. True where it was done.
export async function submit(
  sink: Sink,
  asked: string,
  run: () => Promise<Answer>,
  close: () => void,
  away?: Away,
): Promise<boolean> {
  // the dialog's own while it is open; else the one of a view entered again
  // that is open; else the page's
  const where = (): Sink => (away ? (away.open() ? sink : (away.follower?.()?.sink ?? away.page)) : sink);
  // whether the page's banner was already dealt with by the answer (cleared
  // by a toast, or replaced by the warning of a send done in part)
  let pageSettled = false;
  const routed: Sink = away
    ? {
        clear: () => sink.clear(),
        show: (d, t, x) => {
          if (d) {
            sink.show(d, t, x);
            away.page.clear();
            pageSettled = true;
          } else where().show(d, t, x);
        },
        fail: (e, a) => {
          const w = where();
          // the page's failure says which title it is about; the dialog's does not
          const also = w === away.page ? away.also?.() : undefined;
          if (also) w.fail(e, a, also);
          else w.fail(e, a);
        },
        partly: (t, f) => {
          pageSettled = true;
          sink.clear();
          if (away.page.partly) away.page.partly(t, f);
          else away.page.show(false, t);
        },
      }
    : sink;
  const done = await attempt(routed, asked, () =>
    limited(
      run,
      SEND_LIMIT_MS,
      (a) => {
        if (a.done) away?.late?.();
      },
      (e) => {
        if (!away?.lost || !codeOf(e)) return;
        away.lost();
        routed.fail(e, asked);
      },
    ),
  );
  if (done) {
    // a send done with no text to show (a delete's) took no banner away yet:
    // the page's failure of an earlier send goes now
    if (away && !pageSettled) away.page.clear();
    close();
    // the dialog of a view entered again, open or not, reads its page again
    (away?.visitor?.() ?? away?.follower?.())?.landed();
  }
  return done;
}

// DialogSend is a dialog's send without React: what lives as long as the view
// that opens the dialog (its gate, whether it is sending, whether it is open,
// whether the view is still there) and where an outcome goes. The hook
// (useDialog) holds one and mirrors its busy flag.
export class DialogSend implements Peer {
  private static made = 0;
  private isOpen: boolean;
  private isMounted = true;
  private key: string;
  private readonly gates: SendGates;
  private to: Follower | null = null;

  // key: what this dialog sends (its action and target), the gate's name in
  // gates; none: a key of its own
  constructor(open = false, key: string = `send ${++DialogSend.made}`, gates: SendGates = sendGates) {
    this.isOpen = open;
    this.key = key;
    this.gates = gates;
  }

  sendKey(): string {
    return this.key;
  }
  here(): boolean {
    return this.isOpen && this.isMounted;
  }
  receiver(): Follower | null {
    return this.to;
  }

  // where a send of this key that another visit started shows its answer in
  // this dialog, and what this view does once it was done (close, read again)
  receives(sink: Sink, landed: () => void): void {
    this.to = { sink, landed };
  }

  // true while a send of this key is under way, from this view or an earlier visit
  get busy(): boolean {
    return this.gates.busy(this.key);
  }

  setKey(key: string): void {
    this.key = key;
  }

  // the dialog's own open flag, as the view has it now
  setOpen(open: boolean): void {
    this.isOpen = open;
  }

  // the view is there / the view was left (and the dialog with it)
  enter(): void {
    this.isMounted = true;
    this.gates.join(this);
  }
  leave(): void {
    this.isMounted = false;
    this.gates.leave(this);
  }

  // for useSyncExternalStore: called when busy changes
  subscribe = (listener: () => void): (() => void) => this.gates.subscribe(listener);

  // where a left dialog reports, read when the answer comes: its view's page,
  // or above the views once the view is gone too
  away(page: Sink, above: Sink | null, also?: () => readonly Fact[] | undefined, late?: (page: Sink) => boolean | void, lost?: () => void): Away {
    const mounted = () => this.isMounted;
    return {
      open: () => this.isOpen && this.isMounted,
      also,
      lost,
      // a send done after its limit: what the caller adds, then the page's
      // data is read again, in the view of another visit if there is one,
      // else in this one where it is still there
      late: () => {
        if (late?.(pageFor(mounted(), page, above)) === true) return;
        (this.gates.visitor(this.key, this) ?? (this.isMounted ? this.to : null))?.landed();
      },
      follower: () => this.gates.follower(this.key, this),
      visitor: () => this.gates.visitor(this.key, this),
      get page() {
        return pageFor(mounted(), page, above);
      },
    };
  }

  // the dialog's send: one at a time; close is called where it was done; false
  // for a send refused because one is under way
  async send(
    dialog: Sink,
    page: Sink,
    above: Sink | null,
    asked: string,
    run: () => Promise<Answer>,
    close: () => void,
    also?: () => readonly Fact[] | undefined,
    late?: (page: Sink) => boolean | void,
    lost?: () => void,
  ): Promise<boolean> {
    const r = await this.gates.through(this.key, () => submit(dialog, asked, run, close, this.away(page, above, also, late, lost)));
    return r.sent ? r.value : false;
  }

  // opening a dialog, or clearing it: its own banner, and the one above the views
  clear(dialog: Sink, above: Sink | null): void {
    dialog.clear();
    above?.clear();
  }

  // a delete's send: once it was done the dialog closes and, with the answer
  // in hand, the admin goes to the list, which says what was deleted
  sendDelete(
    dialog: Sink,
    page: Sink,
    above: Sink | null,
    asked: string,
    title: string,
    what: DeleteFiles,
    run: () => Promise<DeleteResult>,
    after: {
      close: () => void;
      toList: (state: { deleted: DeletionNotice }) => void;
      stillHere: () => boolean;
      // the title is gone and the admin is not on its page: whoever shows the
      // list reads it again
      listChanged?: () => void;
      // the answer says that something was kept or failed: the dialog, open
      // on the title's page, shows it and stays
      show?: (notice: DeletionNotice, result: DeleteResult) => void;
    },
  ): Promise<boolean> {
    let result: DeleteResult | null = null;
    // shown in this dialog, where the answer has errors and it is still open
    const stays = (): boolean => {
      if (!result?.errors?.length || !after.show || !this.here() || !after.stillHere()) return false;
      dialog.clear();
      after.show(deletionNotice(title, what, result), result);
      return true;
    };
    // the outcome on the page the admin is on, in the form of the console's
    // other outcomes with facts (the banner with its facts): the status term,
    // the title as data and the counts the list says; a warning where the
    // delete met errors
    const report = (r: DeleteResult) => {
      const notice = deletionNotice(title, what, r);
      const where = pageFor(this.isMounted, page, above);
      if (where.partly) where.partly(TOASTS.deleted, deletionFacts(title, what, r), notice.errors.length ? 'warning' : 'success');
      else where.show(!notice.errors.length, TOASTS.deleted, notice.errors.join('; ') || null);
    };
    return this.send(
      dialog,
      page,
      above,
      asked,
      async () => {
        result = await run();
        // the list says what was deleted: no toast here
        return { done: true, text: '' };
      },
      () => {
        if (stays()) return;
        after.close();
        if (!result) return;
        if (after.stillHere()) {
          after.toList({ deleted: deletionNotice(title, what, result) });
          return;
        }
        // the admin is elsewhere (the list included): the outcome shows
        // there, and a list on screen reads again
        after.listChanged?.();
        report(result);
      },
      // a failure on the title's own page has its heading: no title fact there
      () => (after.stillHere() ? undefined : [{ name: DELETED_FACTS.title, value: title }]),
      // a delete done after the limit: the list reads again. The admin still
      // on the title's page goes to the list, which says what was deleted;
      // what was kept or failed is said, never closed over as if all went
      () => {
        after.listChanged?.();
        if (!result) return false;
        if (!result.errors?.length) {
          if (!after.stillHere()) return false;
          after.close();
          after.toList({ deleted: deletionNotice(title, what, result) });
          return true;
        }
        if (stays()) return true;
        report(result);
        return false;
      },
      // a refusal after the limit is said (a removal that stopped has removed
      // some of it); elsewhere the list reads again
      () => {
        if (!after.stillHere()) after.listChanged?.();
      },
    );
  }
}

// aboveFollows is how long the banner above the views stands: it shows on the
// path the admin is on when it first appears, and goes at the next change of
// path. at is where it first showed (null: none shown); returns the new at
// and whether to clear it now.
export function aboveFollows(at: string | null, path: string, shown: boolean): { at: string | null; clear: boolean } {
  if (!shown) return { at: null, clear: false };
  if (at === null) return { at: path, clear: false };
  return at === path ? { at, clear: false } : { at: null, clear: true };
}

// failureText is the words of an action that failed on its way: what the
// server or the network said.
export function failureText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// refusedAs is the banner of a refusal katalog-manager names by a code, where
// the sentence of what was asked would say less than the code does: a busy
// catalog and a changed number of episodes are said outright, and a removal
// that stopped did remove some (how many, from its words). null: any other
// failure.
function refusedAs(code: string | null, said: string, also: readonly Fact[]): Problem | null {
  // none where the server's words are not to be shown
  const words: Fact[] = said ? [{ name: FAILURE_FACTS.details, value: said }] : [];
  // the dialog's own, with nothing of a server's to show
  if (code === CHANGED_SINCE) return { text: REMOVAL_WORDS.changedSince, details: null, facts: also.length ? also : undefined };
  if (code === 'CATALOG_BUSY') return { text: REMOVAL_WORDS.catalogBusy, details: null, facts: [...words, ...also] };
  if (code === 'CATALOG_FAILED') return { text: REMOVAL_WORDS.catalogFailed, details: null, facts: [...words, ...also] };
  if (code === 'EPISODES_CHANGED') return { text: REMOVAL_WORDS.episodesChanged, details: null, facts: [...words, ...also] };
  if (code !== 'REMOVAL_UNFINISHED') return null;
  const removed = removedOf(said);
  return { text: REMOVAL_WORDS.unfinished, details: null, facts: [...(removed ? [{ name: REMOVAL_WORDS.removed, value: removed }] : []), ...words, ...also] };
}

// failedAs is the banner of an action that failed on its way: the sentence
// of what was asked ("couldn’t start the scan"), and under details the
// cause as a term of REASONS with the server's or network's own words; without
// a sentence, those words.
export function failedAs(asked: string | null, e: unknown, also: readonly Fact[] = []): Problem {
  const said = failureText(e);
  if (asked) return refusedAs(codeOf(e), said, also) ?? { text: asked, details: null, facts: [...causeFacts(said), ...also] };
  return { text: said.startsWith(NO_ANSWER) ? said.slice(NO_ANSWER.length) : said, details: null };
}

/** True when katalog-manager does not know the report, or the leftovers: an
 *  older one answers that the query (or its types) is no field
 *  (graph-gophers' validation errors). */
export function notCheckedHere(error: string | null | undefined): boolean {
  if (!error) return false;
  return (
    /Cannot query field "(libraryCompliance|pipelineRules|queueRework|queueReworkMatching|refreshCompliance|leftovers|removeLeftovers)" on type "(Query|Mutation)"/.test(error) ||
    /Unknown type "Compliance(Kind|Rule)"/.test(error)
  );
}

// what the browsers say for a request that got no answer, for a message that
// was not marked at the fetch call (a test per word: outcome.test.ts)
export const KNOWN_NETWORK_WORDS = /failed to fetch|networkerror|load failed|network request failed/i;

// reasonOf is why a read or an action failed, by its cause: one term of
// REASONS (no answer, the server's problem, a busy server, a request it
// didn't take, not allowed, not found, a server that doesn't know the
// schema), and the server's own words for details. It is the one
// classifier of every read and action; it takes the error or its message.
export function reasonOf(from: unknown): { reason: Reason; details: string; allowed: boolean } {
  const message = typeof from === 'string' ? from : failureText(from);
  // The rule for "server not reachable", in this one place: a request the
  // fetch call itself rejected (marked there, lib/errors reaching), whatever
  // the browser's words; or, for a message that did not come through that
  // call, one of the browsers' known words for it. Any other TypeError (a null
  // read, the answer's body) is the same problem whether it comes as an error
  // or as its message.
  if (message.startsWith(NO_ANSWER)) return { reason: REASONS.unreachable, details: message.slice(NO_ANSWER.length), allowed: true };
  if (notCheckedHere(message)) return { reason: REASONS.tooOld, details: `katalog-manager: ${message}`, allowed: true };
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
  if (KNOWN_NETWORK_WORDS.test(message)) {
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
