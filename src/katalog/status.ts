// The design system's five states: a status's colour, glyph and what a
// screen reader hears before it follow from its state.
export type State = 'neutral' | 'information' | 'success' | 'warning' | 'error';

// The one way the console writes a time, in every language and every browser:
// day, short month name, year, and the 24-hour time: "15 dec 2026, 01:00".
// The date is the design system's own form (its DateCell writes the day first,
// the month short and in lower case, the year: "12 oct 2026"); the design
// system has no formatter to call (DateCell is a component and follows the
// page's language), so the month names are fixed here instead of the
// browser's: no US form, and no "Sept" in one browser and "Sep" in another.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'] as const;

// Formats a day, "27 Dec 2026": a calendar day as it is written, a timestamp
// by its day in the browser's time zone; '—' when absent, the text itself
// when it isn't a day.
export function fmtDay(s: string | null | undefined): string {
  if (!s) return '—';
  const written = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const d = written ? new Date(+written[1], +written[2] - 1, +written[3]) : new Date(s);
  if (isNaN(d.getTime())) return s;
  const month = MONTHS[d.getMonth()];
  return `${d.getDate()} ${month[0].toUpperCase()}${month.slice(1)} ${d.getFullYear()}`;
}

// Formats an ISO timestamp in the browser's time zone; '—' when absent, the
// text itself when it isn't a time.
export function fmtTime(s: string | null | undefined): string {
  if (!s) return '—';
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}`;
}

// The state of a katalog overall, step or scan status, for the design
// system's Status: done is success, a failure needs attention (warning),
// work under way or waiting is information, anything else neutral.
export function statusState(s: string | null | undefined): State {
  switch (s) {
    case 'complete':
    case 'done':
    case 'completed':
      return 'success';
    case 'failed':
    case 'partial_failure':
      return 'warning';
    case 'processing':
    case 'queued':
    case 'in_progress':
    case 'running':
    case 'pending':
      return 'information';
    default:
      return 'neutral';
  }
}
