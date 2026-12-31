import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Banner, Button, Facts, Modal } from '@nalet/design-system';
import { useGql } from '../lib/gql';
import { read } from '../lib/read';
import { FIELDS_SELECTION, type FieldsItem } from './fields';
import { FieldsDialog } from './FieldsDialog';
import { DESCRIBE, MATCH_STATE_QUERY, refusalOf, type MatchState } from './match';
import { failureText, limited } from './outcome';
import { CouldntLoad, Loading, Nothing } from './States';
import { FAILURE_FACTS, MATCH_WORDS as W, TITLE_GONE, type Answer } from './words';

// Describe by hand: the title's fields, which a save keeps by hand, and the
// mark that says so. It reads the fields and what it saw of the match in one
// answer. A save marks the title first, which the catalog refuses where the
// title is not what was seen, and only then writes the fields: a title that was
// matched meanwhile is not written over, and reload reads it anew.

const QUERY = `query DescribeByHand($id: ID!) {
  item(id: $id) { id metadataLocked ${FIELDS_SELECTION} match matchCheck { seen } }
}`;

type Item = FieldsItem & MatchState & { id: string; metadataLocked: boolean };
type Shown = { state: 'loading' } | { state: 'ready'; item: Item } | { state: 'gone' } | { state: 'failed'; error: string };

export function DescribeByHand({
  id,
  busy,
  banner,
  clear,
  send,
  onClose,
  onChanged,
}: {
  id: string;
  busy: boolean;
  banner: ReactNode;
  clear: () => void;
  // the view's gate of this dialog's sends (useDialog.send)
  send: (asked: string, run: () => Promise<Answer>, close: () => void) => Promise<boolean>;
  onClose: () => void;
  // the title was written, or may have changed: the view reads it again
  onChanged: () => void;
}) {
  const gql = useGql();
  const ask = useRef(gql);
  ask.current = gql;
  const [round, setRound] = useState(0);
  const [shown, setShown] = useState<Shown>({ state: 'loading' });
  // what was read of the match changed: the server's words, once it said them
  const [changed, setChanged] = useState<string | null>(null);
  // what the title is after the mark, where a save got that far: the next one
  // is held against this, not against what was read
  const marked = useRef<MatchState | null>(null);
  const saidBox = useRef<HTMLDivElement>(null);
  const there = useRef(true);
  useEffect(() => {
    there.current = true;
    return () => {
      there.current = false;
    };
  }, []);

  useEffect(
    () =>
      read(() => limited(() => ask.current<{ item: Item | null }>(QUERY, { id })), {
        start: () => setShown({ state: 'loading' }),
        data: (d) => setShown(d.item ? { state: 'ready', item: d.item } : { state: 'gone' }),
        error: (error) => setShown({ state: 'failed', error }),
        done: () => {},
      }),
    [id, round],
  );

  useEffect(() => {
    if (changed !== null) saidBox.current?.focus();
  }, [changed]);

  function reload() {
    clear();
    setChanged(null);
    marked.current = null;
    setRound((n) => n + 1);
  }

  if (shown.state !== 'ready') {
    return (
      <Modal
        open
        onClose={onClose}
        title={W.describeByHand}
        footer={
          <Button variant="ghost" size="sm" onClick={onClose}>
            {W.cancel}
          </Button>
        }
      >
        {shown.state === 'loading' && <Loading what="Loading the title" />}
        {shown.state === 'failed' && <CouldntLoad what="the title" error={shown.error} onRetry={reload} size="sm" headingLevel={3} />}
        {shown.state === 'gone' && <Nothing title={TITLE_GONE} />}
      </Modal>
    );
  }
  const { item } = shown;
  // a banner of this dialog; one that was left says it on the page instead
  const stop = (said: string): Answer => {
    if (!there.current) return { done: false, text: '', details: said };
    setChanged(said);
    return { done: false, text: '', quiet: true };
  };
  // The mark, ahead of the fields: an answer ends the save with nothing
  // written. The title is looked at before it, as the catalog compares nothing
  // where nothing was seen of a title without a match.
  async function mark(): Promise<Answer | null> {
    setChanged(null);
    const was = marked.current ?? item;
    const seen = was.matchCheck?.seen ?? null;
    const now = (await ask.current<{ item: MatchState | null }>(MATCH_STATE_QUERY, { id })).item;
    if (!now || now.match !== was.match || (now.matchCheck?.seen ?? null) !== seen) return stop('');
    try {
      const d = await ask.current<{ describeByHand: MatchState }>(DESCRIBE, { id, on: true, seen });
      marked.current = d.describeByHand;
    } catch (e) {
      onChanged();
      if (refusalOf(e)?.action !== 'reload') throw e;
      return stop(failureText(e));
    }
    onChanged();
    return null;
  }
  return (
    <FieldsDialog
      key={round}
      item={item}
      busy={busy}
      banner={
        <>
          {changed !== null && (
            <div ref={saidBox} tabIndex={-1} className="kat__banner-holder">
              <Banner
                state="warning"
                details={changed ? <Facts items={[{ name: FAILURE_FACTS.details, value: changed }]} aria-label={`${W.changed}, details`} /> : undefined}
                actions={
                  <Button variant="ghost" size="sm" onClick={reload}>
                    {W.reload}
                  </Button>
                }
              >
                {W.changed}
              </Banner>
            </div>
          )}
          {banner}
        </>
      }
      send={(asked, run, close) =>
        send(asked, run, () => {
          close();
          onChanged();
        })
      }
      onAnswer={() => onChanged()}
      onClose={onClose}
      describe={{ mark }}
    />
  );
}
