// The parts the lists of the console share (section Lists): the rows shown of
// all that match with the next page, and the sort picked in a select where
// the headers that sort have folded away.
import type { Ref } from 'react';
import { Button, Field, Select, Text } from '@nalet/design-system';
import { ReadFailed } from './States';
import { LIST_WORDS as W } from './words';

// ListFooter is what stands under a table: the rows shown of all that match,
// and the next page. After a page that failed, the banner with its try again
// takes the button's place.
export function ListFooter({
  footer,
  what,
  loading,
  error,
  moreRef,
  retryRef,
  onMore,
}: {
  footer: { shown: string; more: string | null } | null;
  /** what the list holds: "the titles" */
  what: string;
  loading: boolean;
  /** the next page that failed */
  error: string | null;
  moreRef: Ref<HTMLButtonElement>;
  retryRef: Ref<HTMLButtonElement>;
  onMore: (what: 'more' | 'again') => void;
}) {
  if (!footer) return null;
  return (
    <>
      <div className="kat__more">
        <Text variant="dim">{footer.shown}</Text>
        {footer.more && !error && (
          <Button ref={moreRef} size="sm" loading={loading} onClick={() => onMore('more')}>
            {footer.more}
          </Button>
        )}
      </div>
      {error && <ReadFailed action="load" what={what} error={error} retryRef={retryRef} onRetry={() => onMore('again')} />}
    </>
  );
}

// SortSelect is the select "sort" of a narrow box: the columns that sort, by
// name.
export function SortSelect<K extends string>({ value, options, onPick }: { value: K; options: readonly { value: K; label: string }[]; onPick: (key: K) => void }) {
  return (
    <Field label={W.sort} className="kat__sort">
      <Select selectSize="sm" value={value} options={[...options]} onChange={(e) => onPick(e.target.value as K)} />
    </Field>
  );
}
