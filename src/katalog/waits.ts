// Why a title waits, as its steps' details say it: no React, so `npm test`
// runs it under node as it is. The forms:
//
// - katalog-manager, on the package or take-in step it keeps waiting:
//   "waits_for=storage subtitle_file=<name>", the reason "storage" or
//   "permission", the file "subtitle_file" or, where the source's record is
//   what can't be read, "record". The name is last, as it may hold spaces.
// - katalog-manager and the workers, on a step whose title waits on a storage:
//   "waits_for=no-room", "waits_for=storage-away" or
//   "waits_for=not-mounted:<name>" (the name of a volume the step's worker has
//   not mounted). On a step that reads the original, what it said before
//   follows after "; ".
// - the transcoder, on its own step: "waiting=storage why=<technical text>".
//
// Every other text says nothing here: the details of a step hold many things.
import { WAIT_WORDS as W } from './words.ts';

export interface WaitingStep {
  step: string;
  status: string;
  details?: string | null;
}

export interface Wait {
  reason: 'storage' | 'permission' | 'room' | 'not-mounted';
  // the volume that is not mounted
  volume?: string;
  // what can't be read, where the step names it
  file: { kind: 'subtitle' | 'record'; name: string } | null;
}

const CATALOG = /^waits_for=(storage|permission) (subtitle_file|record)=([\s\S]+)$/;
// a volume's name as katalog-manager allows it
const STORAGE = /^waits_for=(no-room|storage-away|not-mounted:([a-z][a-z0-9-]{0,29}))(; [\s\S]*)?$/;
const TRANSCODER = /^waiting=storage why=/;

/** What a step waits for, or null. A step that ended or failed keeps what it
 *  said, so only one that is pending or running waits. */
export function waitOf(s: WaitingStep): Wait | null {
  if (s.status !== 'pending' && s.status !== 'in_progress') return null;
  const details = s.details ?? '';
  const m = CATALOG.exec(details);
  if (m) {
    return { reason: m[1] as Wait['reason'], file: { kind: m[2] === 'record' ? 'record' : 'subtitle', name: m[3] } };
  }
  const on = STORAGE.exec(details);
  if (on) {
    if (on[2]) return { reason: 'not-mounted', volume: on[2], file: null };
    return { reason: on[1] === 'no-room' ? 'room' : 'storage', file: null };
  }
  return TRANSCODER.test(details) ? { reason: 'storage', file: null } : null;
}

/** What a title's steps wait for, each wait once; one that names no file is
 *  left out where another of the same reason names one. */
export function waitsOf(steps: readonly WaitingStep[]): Wait[] {
  const all = steps.map(waitOf).filter((w): w is Wait => w !== null);
  const out = new Map<string, Wait>();
  for (const w of all) {
    if (!w.file && all.some((o) => o.file && o.reason === w.reason)) continue;
    out.set(JSON.stringify(w), w);
  }
  return [...out.values()];
}

/** The waits as facts: what is waited for, and the file's name. */
export function waitFacts(waits: readonly Wait[]): { id: string; name: string; value: string }[] {
  return waits.flatMap((w, i) => [
    { id: `for-${i}`, name: W.waitsFor, value: w.reason === 'not-mounted' ? W.notMounted(w.volume!) : W[w.reason] },
    ...(w.file ? [{ id: `file-${i}`, name: w.file.kind === 'record' ? W.record : W.subtitleFile, value: w.file.name }] : []),
  ]);
}
