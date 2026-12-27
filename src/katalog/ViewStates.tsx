// The states of the views movies, series and other, and of a title's page
// (section States): nothing for the first 0.4 seconds, the reason by its cause
// with try again, and a warning over rows that couldn't be read again.
import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { Banner, Button, EmptyState, Spinner, Text } from '@nalet/design-system';
import { RefreshCw } from 'lucide-react';
import { causeOf } from './cause';
import { TITLES_WORDS as W, couldnt, staleSince } from './words';

/** The wait before anything says that something is loading. */
export const LOADING_AFTER_MS = 400;

/** True once after ms have passed since on became true. */
export function useAfter(on: boolean, ms: number = LOADING_AFTER_MS): boolean {
  const [after, setAfter] = useState(false);
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setAfter(true), ms);
    return () => {
      clearTimeout(t);
      setAfter(false);
    };
  }, [on, ms]);
  return on && after;
}

/** A page about one thing while it loads: the loader in the middle with its
 *  line, after the first 0.4 seconds. */
export function PageLoading({ what }: { what: string }) {
  const shown = useAfter(true);
  return (
    <div className="kat__page-state" role="status">
      {shown && (
        <>
          <Spinner /> <Text variant="muted">{what}</Text>
        </>
      )}
    </div>
  );
}

/** A view or a part that couldn't load: the empty state of the kind error,
 *  its title, the reason, try again and the status under details. */
export function CouldNot({
  what,
  title,
  error,
  onRetry,
  retryRef,
  headingLevel = 3,
  size = 'sm',
  back,
}: {
  /** what couldn't be read: "the movies" */
  what?: string;
  /** the whole title, where it is not "couldn’t load" and what */
  title?: string;
  error: string;
  onRetry: () => void;
  retryRef?: Ref<HTMLButtonElement>;
  headingLevel?: 2 | 3;
  size?: 'sm' | 'md' | 'lg';
  /** where the server refused the admin: the way back */
  back?: ReactNode;
}) {
  const c = causeOf(error);
  return (
    <EmptyState
      illustration="error"
      size={size}
      headingLevel={headingLevel}
      title={c.allowed ? (title ?? couldnt('load', what ?? '')) : W.noAccess}
      description={c.allowed ? c.sentence : undefined}
      details={c.details || undefined}
      actions={
        c.allowed ? (
          <Button ref={retryRef} size="sm" leading={<RefreshCw size={14} />} onClick={onRetry}>
            {W.tryAgain}
          </Button>
        ) : (
          back
        )
      }
    />
  );
}

/** The rows stay, under a warning: what was loaded when. */
export function Stale({ since, error, onRetry, retryRef }: { since: number; error: string; onRetry: () => void; retryRef?: Ref<HTMLButtonElement> }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const c = causeOf(error);
  return (
    <Banner
      state="warning"
      details={c.details || c.sentence}
      actions={
        <Button ref={retryRef} variant="ghost" size="sm" leading={<RefreshCw size={14} />} onClick={onRetry}>
          {W.tryAgain}
        </Button>
      }
    >
      {c.allowed ? staleSince(Math.floor((now - since) / 60_000)) : W.noAccess}
    </Banner>
  );
}
