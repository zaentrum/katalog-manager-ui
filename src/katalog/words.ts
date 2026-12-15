// The console's words for what an action did and what it couldn't do, in one
// place: a toast is one or two words from TOASTS, a banner says what could not
// be done in a few fixed words ("couldn’t retry Transcode"), and the
// technical part sits under its details. Pure, so npm test runs it under
// node.

// What an action did: the toast's whole text. The state of the thing
// (locked, packaged) is a status on its page, not a sentence here.
export const TOASTS = {
  scanStarted: 'scan started',
  enriched: 'enriched',
  matched: 'matched',
  saved: 'saved',
  unlocked: 'unlocked',
  packaging: 'packaging',
  alreadyPackaging: 'already packaging',
  validated: 'validated',
  reencoding: 're-encoding',
  retried: 'retried',
  set: 'set',
  cleared: 'cleared',
  created: 'created',
  deleted: 'deleted',
  languageSet: 'language set',
} as const;

// The empty states, one short term each, the same wherever a view shows it.
export const EMPTY = {
  activity: 'no activity yet',
  steps: 'no steps',
  failed: 'no failed steps',
  episodes: 'no episodes',
  tracks: 'no tracks',
  rules: 'no rules',
} as const;

// The words of the tracks dialog: the choices that are not a language, the
// code's label, and the one fact an admin acts on: a set language reaches the
// package only when the title is packaged again.
export const TRACK_WORDS = {
  asSource: 'as source',
  anotherCode: 'another code',
  codeLabel: 'ISO 639-2 code',
  appliedToPackage: 'applied to package',
  afterReencode: 'after re-encode',
} as const;

// The banner where the service cannot retry; its reason is under details.
export const RETRIES_UNAVAILABLE = 'retries unavailable';

// The banner of an action done in part, its counts under details.
export const PARTLY_REENCODED = 're-encode partly started';

export type ToastWord = (typeof TOASTS)[keyof typeof TOASTS];

// couldnt is a banner's words: the action and the thing, "couldn’t retry
// Transcode".
export function couldnt(action: string, thing: string): string {
  return `couldn’t ${action} ${thing}`;
}

// What a server's answer to an action says, as the action's verdict: done,
// or not, with the server's words kept for details.
export interface Answer {
  done: boolean;
  // the toast's words where done
  text: string;
  // the server's words, under details where not done
  details?: string | null;
}

function said(status: string, message: string | null | undefined): string | null {
  return [status, message].filter((s) => s && s.trim()).join(': ') || null;
}

// enrichAnswer: katalog-manager answers an enrich or a match with a status;
// only "done" did it (not_found, failed and skipped did not).
export function enrichAnswer(r: { status: string; message?: string | null }, text: string): Answer {
  return { done: r.status.toLowerCase() === 'done', text, details: said(r.status, r.message) };
}

// The buckets of a series' rollup that are a fault in an episode; "ok" and
// "retired" are not.
const WRONG_EPISODES = ['no_package', 'stale', 'source_missing', 'lost', 'codec_mismatch', 'with_findings'];

// validateAnswer: a title that validates has the code "ok"; any other code is
// a finding, not a validation. A series is always "series", with one finding
// per bucket of its episodes (its message the rollup): it validates only
// where no bucket of a wrong episode holds one.
export function validateAnswer(r: { code: string; message?: string | null; findings?: readonly { code: string; message?: string | null }[] | null }): Answer {
  const code = r.code.toLowerCase();
  const wrong = (r.findings ?? []).some((f) => WRONG_EPISODES.includes(f.code) && Number(f.message) > 0);
  const done = code === 'ok' || (code === 'series' && !wrong);
  return { done, text: TOASTS.validated, details: said(r.code, r.message) };
}

// retryAnswer: a retry that took (retried) is done; one that didn't says why.
export function retryAnswer(retried: boolean, message: string | null | undefined): Answer {
  return { done: retried, text: TOASTS.retried, details: message || null };
}

// packageAnswer: queued, or already under way.
export function packageAnswer(r: { alreadyActive?: boolean | null; message?: string | null }): Answer {
  return { done: true, text: r.alreadyActive ? TOASTS.alreadyPackaging : TOASTS.packaging, details: r.message || null };
}
