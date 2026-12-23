import type { ReactNode, Ref } from 'react';
import { Banner, Button, EmptyState, Facts, Spinner, Text } from '@nalet/design-system';
import { RefreshCw } from 'lucide-react';
import { causeFacts, couldntLoad, reasonOf } from './outcome';
import { couldnt } from './words';

// Loading is a view's loading state: the loader with its one line, which a
// screen reader hears once.
export function Loading({ what }: { what: string }) {
  return (
    <div className="kat__state" role="status">
      <Spinner /> <Text variant="muted">{what}</Text>
    </div>
  );
}

// Nothing is a list or a part that holds nothing yet: the design system's
// empty state, inside the table or the panel it stands for, with its one term
// of the word list.
export function Nothing({ title, headingLevel = 3 }: { title: string; headingLevel?: 2 | 3 | 4 | 5 | 6 }) {
  return <EmptyState illustration="empty" size="sm" headingLevel={headingLevel} title={title} />;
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
  retryRef,
}: {
  what: string;
  error: string;
  onRetry?: () => void;
  size?: 'sm' | 'md' | 'lg';
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  /** for a view that puts the focus back on try again */
  retryRef?: Ref<HTMLButtonElement>;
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
          <Button ref={retryRef} size="sm" leading={<RefreshCw size={14} />} onClick={onRetry}>
            try again
          </Button>
        ) : undefined
      }
    />
  );
}

// ReadFailed is a read that failed in a part the chapter leaves as built:
// the design system's error banner, what could not be read ("couldn’t
// refresh the failed steps"), the cause as a term and the server's words
// under details, and try again. action: "load" where what failed was never
// on the screen (the titles' next page).
export function ReadFailed({
  what,
  error,
  onRetry,
  actions,
  action = 'refresh',
  retryRef,
}: {
  what: string;
  error: string;
  onRetry: () => void;
  actions?: ReactNode;
  action?: 'refresh' | 'load';
  /** for a view that puts the focus back on try again */
  retryRef?: Ref<HTMLButtonElement>;
}) {
  const r = reasonOf(error);
  return (
    <Banner
      state="error"
      details={<Facts items={causeFacts(error)} aria-label={`${couldnt(action, what)}, details`} />}
      actions={
        <>
          <Button ref={retryRef} variant="ghost" size="sm" leading={<RefreshCw size={14} />} onClick={onRetry}>
            try again
          </Button>
          {actions}
        </>
      }
    >
      {r.allowed ? couldnt(action, what) : 'you don’t have access to this'}
    </Banner>
  );
}
