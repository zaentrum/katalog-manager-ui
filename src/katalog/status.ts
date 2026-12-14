// The design system's five states: a status's colour, glyph and what a
// screen reader hears before it follow from its state.
export type State = 'neutral' | 'information' | 'success' | 'warning' | 'error';

// Formats an ISO timestamp compactly; '—' when absent.
export function fmtTime(s: string | null | undefined): string {
  if (!s) return '—';
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  return d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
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
    case 'pending':
      return 'information';
    default:
      return 'neutral';
  }
}
