import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Badge, Button, Facts, Field, Input, Modal, Textarea } from '@nalet/design-system';
import { Unlock } from 'lucide-react';
import { useGql } from '../lib/gql';
import { codeOf } from '../lib/errors';
import { sendsOnEnter } from './keys';
import {
  FIELDS,
  FIELDS_SELECTION,
  afterGiveBack,
  changes,
  described,
  fieldName,
  formOf,
  notNumbers,
  refusedField,
  sourceWord,
  type FieldKey,
  type FieldsItem,
  type Form,
} from './fields';
import { EDIT_FACTS, FIELD_ACTIONS, MATCH_WORDS, TOASTS, couldnt, type Answer } from './words';

const WRITE = `mutation($id:ID!,$set:ItemFieldsInput,$back:[ItemField!]){ updateItemFields(id:$id,set:$set,giveBack:$back){ id metadataLocked ${FIELDS_SELECTION} } }`;

export type Written = FieldsItem & { id: string; metadataLocked: boolean };

// The edit dialog of a title whose fields have sources: a save sends the
// changed fields alone, and a field that is by hand can be given back. What is
// typed lives here, for as long as the dialog is open. Leaving it drops what
// was typed, as the console's other dialogs do.
export function FieldsDialog({
  item,
  busy,
  banner,
  send,
  onAnswer,
  onClose,
  unlock,
  describe,
}: {
  item: FieldsItem & { id: string; metadataLocked: boolean };
  busy: boolean;
  banner: ReactNode;
  // the page's gate of this dialog's sends (useDialog.send)
  send: (asked: string, run: () => Promise<Answer>, close: () => void) => Promise<boolean>;
  // what the catalog answered of a write: the page shows it
  onAnswer: (answered: Written) => void;
  onClose: () => void;
  unlock?: { sending: boolean; run: () => void };
  // the same form as describe by hand: a save writes every field that holds a
  // value and marks the title; neither a field is given back nor unlocked
  // here. check comes before the write and mark after it; an answer of either
  // ends the save.
  describe?: { check: () => Promise<Answer | null>; mark: () => Promise<Answer | null> };
}) {
  const gql = useGql();
  // the fields as the dialog was given them: what differs is what is sent
  const [was, setWas] = useState<Form>(() => formOf(item));
  const [form, setForm] = useState<Form>(was);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [sending, setSending] = useState<'save' | FieldKey | null>(null);
  // the field that takes the focus once the send is over and it can; a
  // description by hand begins in the title
  const [focusOn, setFocusOn] = useState<FieldKey | null>(describe ? 'title' : null);
  const body = useRef<HTMLDivElement>(null);
  // a refusal stands at its field only while there is a dialog to show it in
  const there = useRef(true);
  useEffect(() => {
    there.current = true;
    return () => {
      there.current = false;
    };
  }, []);
  useEffect(() => {
    if (!focusOn || busy) return;
    body.current?.querySelector<HTMLElement>(`[data-field="${focusOn}"] :is(input, textarea)`)?.focus();
    setFocusOn(null);
  }, [focusOn, busy]);

  const at = (key: FieldKey, message: string): Answer => {
    setErrors({ [key]: message });
    setFocusOn(key);
    return { done: false, text: '', quiet: true };
  };

  // one write, and its refusal where it belongs
  async function write(variables: { set?: unknown; back?: string[] }, given: FieldKey | null): Promise<Written | Answer> {
    try {
      const d = await gql<{ updateItemFields: Written }>(WRITE, { id: item.id, ...variables });
      return d.updateItemFields;
    } catch (e) {
      if (!there.current) throw e;
      const refused = refusedField(e);
      if (refused) return at(refused.key, refused.message);
      if (given && codeOf(e) === 'ENRICHMENT_UNAVAILABLE') return at(given, FIELD_ACTIONS.noAnswer);
      throw e;
    }
  }

  async function save() {
    const bad = notNumbers(form);
    if (bad.length) {
      setErrors(Object.fromEntries(bad.map((k) => [k, FIELD_ACTIONS.notANumber])));
      setFocusOn(bad[0]);
      return;
    }
    const set = describe ? described(was, form) : changes(was, form);
    setErrors({});
    await send(
      couldnt('save', describe ? MATCH_WORDS.details : 'the title'),
      async () => {
        if (!describe && !Object.keys(set).length) return { done: true, text: TOASTS.noChanges };
        setSending('save');
        try {
          const stopped = await describe?.check();
          if (stopped) return stopped;
          if (Object.keys(set).length) {
            const answered = await write({ set }, null);
            if ('done' in answered) return answered;
            onAnswer(answered);
          }
          return (await describe?.mark()) ?? { done: true, text: TOASTS.saved };
        } finally {
          setSending(null);
        }
      },
      onClose,
    );
  }

  async function giveBack(key: FieldKey) {
    const { named } = FIELDS.find((f) => f.key === key)!;
    setErrors({});
    await send(
      couldnt('save', 'the title'),
      async () => {
        setSending(key);
        try {
          const answered = await write({ back: [named] }, key);
          if ('done' in answered) return answered;
          onAnswer(answered);
          const next = formOf(answered);
          setForm((typed) => afterGiveBack(typed, was, next, key));
          setWas(next);
          // its button is gone with the source: the focus goes to the field
          setFocusOn(key);
          return { done: true, text: '' };
        } finally {
          setSending(null);
        }
      },
      // the dialog stays
      () => {},
    );
  }

  const enter = (e: KeyboardEvent<HTMLElement>) => {
    if (!sendsOnEnter(e.nativeEvent, busy)) return;
    e.preventDefault();
    void save();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={describe ? MATCH_WORDS.describeByHand : 'edit metadata'}
      footer={
        <>
          {item.metadataLocked && !describe && unlock && (
            <Button variant="ghost" size="sm" leading={<Unlock size={13} />} loading={unlock.sending} disabled={busy} onClick={unlock.run}>
              unlock
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onClose}>
            cancel
          </Button>
          <Button size="sm" loading={sending === 'save'} disabled={busy} onClick={() => void save()}>
            save
          </Button>
        </>
      }
    >
      <div className="kat__form" ref={body}>
        {banner}
        <Facts items={describe ? [MATCH_WORDS.keptByHand] : EDIT_FACTS} aria-label="saving" />
        {FIELDS.map(({ key, kind }) => {
          const source = item.fieldSources?.[key];
          const word = sourceWord(source);
          const name = fieldName(key);
          const control = {
            value: form[key],
            disabled: busy,
            onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
              const value = e.target.value;
              setForm((f) => ({ ...f, [key]: value }));
              setErrors((all) => ({ ...all, [key]: undefined }));
            },
          };
          return (
            <div key={key} className="kat__field" data-field={key}>
              <Field
                label={
                  <>
                    {name}
                    {word && (
                      <>
                        {' '}
                        <Badge tone="neutral">{word}</Badge>
                      </>
                    )}
                  </>
                }
                hint={kind === 'list' ? FIELD_ACTIONS.byCommas : undefined}
                error={errors[key]}
              >
                {kind === 'long' ? (
                  <Textarea {...control} rows={6} />
                ) : (
                  <Input {...control} onKeyDown={enter} inputMode={kind === 'number' ? 'numeric' : undefined} />
                )}
              </Field>
              {source === 'MANUAL' && !describe && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="kat__give-back"
                  aria-label={FIELD_ACTIONS.giveBackOf(name)}
                  loading={sending === key}
                  disabled={busy}
                  onClick={() => void giveBack(key)}
                >
                  {FIELD_ACTIONS.giveBack}
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
