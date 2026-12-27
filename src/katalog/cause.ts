// How the views movies, series and other, and the series' and episode's pages,
// say why they couldn't load (section States). Pure, so npm test runs it under
// node.
import { reasonOf } from './outcome.ts';
import { REASONS, REASON_SENTENCES } from './words.ts';

const STATUS_TEXT: Record<string, string> = {
  '400': 'Bad Request',
  '401': 'Unauthorized',
  '404': 'Not Found',
  '408': 'Request Timeout',
  '429': 'Too Many Requests',
  '500': 'Internal Server Error',
  '502': 'Bad Gateway',
  '503': 'Service Unavailable',
  '504': 'Gateway Timeout',
};

/** Why something couldn't load: the sentence of its cause, the status or the
 *  server's words for details, and whether the admin may see it at all. */
export function causeOf(error: string): { sentence: string; details: string; allowed: boolean } {
  const r = reasonOf(error);
  const details = r.details.replace(/^HTTP (\d{3})$/, (all, code) => (STATUS_TEXT[code] ? `${all} ${STATUS_TEXT[code]}` : all));
  const sentence =
    r.reason === REASONS.unreachable
      ? REASON_SENTENCES.unreachable
      : r.reason === REASONS.busy
        ? REASON_SENTENCES.busy
        : r.reason === REASONS.problem
          ? REASON_SENTENCES.problem
          : REASON_SENTENCES.rejected;
  return { sentence, details, allowed: r.allowed };
}
