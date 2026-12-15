// How a view says where it stands and what an action did (sections The
// design system's parts, and the console's own, and States): a toast says
// what an action did and leaves by itself; a banner says what could not be
// done, with the technical part under details, and stays until it is
// dismissed; a view that couldn't load says so in the design system's empty
// state, with the reason by its cause. Pure, so npm test runs it under node.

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

// submit runs a dialog's send with attempt, and calls close only where it was
// done: a failed send leaves the dialog open, every field as typed, and its
// banner is the dialog's own. True where it was done.
export async function submit(
  sink: Sink,
  asked: string,
  run: () => Promise<{ done: boolean; text: string; details?: string | null }>,
  close: () => void,
): Promise<boolean> {
  const done = await attempt(sink, asked, run);
  if (done) close();
  return done;
}

// failureText is the words of an action that failed on its way: what the
// server or the network said.
export function failureText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// failedAs is the banner of an action that failed on its way: the sentence
// of what was asked ("Couldn't start the scan."), the server's or network's
// words under details; without a sentence, those words.
export function failedAs(asked: string | null, e: unknown): Problem {
  const said = failureText(e);
  return asked ? { text: asked, details: said || null } : { text: said, details: null };
}

// reasonOf is why a read failed, by its cause, in the section Words' words:
// no answer, the server's problem, a busy server, a request it didn't take.
export function reasonOf(message: string): { reason: string; details: string; allowed: boolean } {
  const http = /^katalog-manager (\d{3})$/.exec(message.trim());
  if (http) {
    const status = Number(http[1]);
    const details = `HTTP ${status}`;
    if (status === 403) return { reason: '', details, allowed: false };
    if (status === 408) return { reason: 'Can’t reach the server.', details, allowed: true };
    if (status === 429) return { reason: 'The server is busy.', details, allowed: true };
    if (status >= 500) return { reason: 'The server ran into a problem.', details, allowed: true };
    return { reason: 'The server didn’t accept the request. Check for an app update.', details, allowed: true };
  }
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
    return { reason: 'Can’t reach the server.', details: message, allowed: true };
  }
  if (/Cannot query field|Unknown (type|argument)/.test(message)) {
    return { reason: 'The server didn’t accept the request. Check for an app update.', details: message, allowed: true };
  }
  return { reason: 'The server ran into a problem.', details: message, allowed: true };
}

// couldntLoad is the empty state of a view that couldn't load (what: "the
// scans"): its title, the reason and the details; "you don't have access to
// this" where the server refused the admin.
export function couldntLoad(what: string, message: string): { title: string; reason: string; details: string } {
  const r = reasonOf(message);
  return r.allowed
    ? { title: `couldn’t load ${what}`, reason: r.reason, details: r.details }
    : { title: 'you don’t have access to this', reason: '', details: r.details };
}
