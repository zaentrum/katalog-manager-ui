// A title's status (section A title's status): one word, the same wherever the
// title stands, in a row, on a poster and in the head of its page.
// katalog-manager says it (catalogStatus). Pure, so npm test runs it under
// node.
import type { State } from './status.ts';
import { UNKNOWN_STATUS } from './words.ts';

export type CatalogStatus = 'FAILED' | 'PARTLY_FAILED' | 'FILE_GONE' | 'RUNNING' | 'WAITING' | 'DONE' | 'NOT_APPLICABLE';

export interface StatusShown {
  state: State;
  text: string;
  // mark: something is to be seen to, so a poster carries it
  mark: boolean;
}

const SHOWN: Record<CatalogStatus, StatusShown> = {
  FAILED: { state: 'warning', text: 'failed', mark: true },
  PARTLY_FAILED: { state: 'warning', text: 'partly failed', mark: true },
  FILE_GONE: { state: 'error', text: 'file gone', mark: true },
  RUNNING: { state: 'information', text: 'running', mark: true },
  WAITING: { state: 'information', text: 'waiting', mark: true },
  DONE: { state: 'success', text: 'done', mark: false },
  NOT_APPLICABLE: { state: 'neutral', text: 'not applicable', mark: false },
};

// statusShown is how a title's status is written: a series' file that is gone
// is one of its episodes', "files gone". A status the console does not know,
// or none, is "unknown" and marks nothing.
export function statusShown(status: string | null | undefined, type: string): StatusShown {
  if (!status || !Object.hasOwn(SHOWN, status)) return { state: 'neutral', text: UNKNOWN_STATUS, mark: false };
  const s = SHOWN[status as CatalogStatus];
  return status === 'FILE_GONE' && type === 'series' ? { ...s, text: 'files gone' } : s;
}
