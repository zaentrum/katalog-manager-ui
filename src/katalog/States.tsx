import type { ReactNode } from 'react';
import { Banner, Button, EmptyState, Spinner, Text } from '@nalet/design-system';
import { RefreshCw } from 'lucide-react';
import { couldntLoad, reasonOf } from './outcome';

// Loading is a view's loading state: the loader with its one line, which a
// screen reader hears once.
export function Loading({ what }: { what: string }) {
  return (
    <div className="kat__state" role="status">
      <Spinner /> <Text variant="muted">{what}</Text>
    </div>
  );
}

// CouldntLoad is a view or a part that couldn't load: the design system's
// empty state of the kind error, with the reason by its cause, try again,
// and the details.
export function CouldntLoad({
  what,
  error,
  onRetry,
  size,
  headingLevel,
}: {
  what: string;
  error: string;
  onRetry?: () => void;
  size?: 'sm' | 'md' | 'lg';
  headingLevel?: 2 | 3 | 4 | 5 | 6;
}) {
  const c = couldntLoad(what, error);
  return (
    <EmptyState
      illustration="error"
      size={size}
      headingLevel={headingLevel}
      title={c.title}
      description={c.reason || undefined}
      details={c.details || undefined}
      actions={
        onRetry ? (
          <Button size="sm" leading={<RefreshCw size={14} />} onClick={onRetry}>
            try again
          </Button>
        ) : undefined
      }
    />
  );
}

// ReadFailed is a read that failed in a part the chapter leaves as built:
// the design system's error banner, the reason by its cause, the details,
// and try again.
export function ReadFailed({ error, onRetry, actions }: { error: string; onRetry: () => void; actions?: ReactNode }) {
  const r = reasonOf(error);
  return (
    <Banner
      state="error"
      details={r.details}
      actions={
        <>
          <Button variant="ghost" size="sm" leading={<RefreshCw size={14} />} onClick={onRetry}>
            try again
          </Button>
          {actions}
        </>
      }
    >
      {r.allowed ? r.reason : 'you don’t have access to this'}
    </Banner>
  );
}
