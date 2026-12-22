import { useState, type ReactNode } from 'react';
import { ActionMenu, Badge, Button, DataTable, Facts, Field, Input, Modal, Select } from '@nalet/design-system';
import type { DataTableColumn } from '@nalet/design-system';
import { Languages } from 'lucide-react';
import { useQuery } from '../lib/useQuery';
import { useGql } from '../lib/gql';
import { Loading, Nothing, ReadFailed } from './States';
import { EMPTY, TOASTS, TRACK_WORDS, actionsFor, couldnt } from './words';
import { useDialog } from './useOutcome';
import { TRACKS_POPIN } from './tables';
import type { Sink } from './outcome';
import {
  ANOTHER_CODE,
  choiceOf,
  languageOptions,
  languageText,
  languageToSet,
  trackFacts,
  trackName,
  type Track,
} from './tracks';

// The title's tracks, asked apart from the item, so the rest of the item
// page still reads from a katalog-manager older than the tracks: the console
// is released apart from it.
const TRACKS_Q = `query ItemTracks($id: ID!) {
  item(id: $id) {
    tracks { kind ordinal sourceLanguage languageOverride effectiveLanguage title format forced reported }
  }
}`;
const SET_LANGUAGE = `mutation($i:ID!,$k:String!,$o:Int!,$l:String){ setTrackLanguage(itemId:$i, kind:$k, ordinal:$o, language:$l){ id } }`;

// TrackLanguages lists the audio and subtitle tracks of a title's source,
// each with the language its source tags it with, the one an admin set and
// the one it plays as, and sets or clears the one set.
export function TrackLanguages({ itemId, page }: { itemId: string; page: Sink }) {
  const { data, loading, error, refetch } = useQuery<{ item: { tracks: Track[] } | null }>(TRACKS_Q, { id: itemId }, [itemId]);
  const gql = useGql();
  const [editing, setEditing] = useState<Track | null>(null);
  // the dialog's send is the view's: a dialog left and opened again shows it
  // under way; once left, a failure is the page's banner
  const dialog = useDialog(!!editing, page, `track language ${itemId} ${editing?.kind ?? ''} ${editing?.ordinal ?? ''}`, () => {
    setEditing(null);
    refetch();
  });

  async function save(track: Track, language: string | null) {
    await dialog.send(
      couldnt('set', `the language of ${trackName(track)}`),
      async () => {
        await gql<Record<string, unknown>>(SET_LANGUAGE, { i: itemId, k: track.kind, o: track.ordinal, l: language });
        return { done: true, text: TOASTS.languageSet };
      },
      () => {
        setEditing(null);
        refetch();
      },
    );
  }

  if (loading && !data) return <Loading what="loading tracks…" />;
  if (error && !data) return <ReadFailed what="the tracks" error={error} onRetry={refetch} />;
  const tracks = data?.item?.tracks ?? [];
  const none = <span className="kat__muted">—</span>;
  // source and set language drop under the track as the table narrows (TRACKS_POPIN)
  const cols: DataTableColumn<Track>[] = [
    { id: 'kind', header: 'track', importance: 'high', cell: (t) => <span className="kat__mono">{trackName(t)}</span> },
    { id: 'title', header: 'title tag', wrapHeader: true, importance: 'low', cell: (t) => (trackFacts(t).tag ? <span className="kat__break">{trackFacts(t).tag}</span> : none) },
    { id: 'format', header: 'format', importance: 'low', cell: (t) => trackFacts(t).format ?? none },
    { id: 'forced', header: 'forced', importance: 'low', cell: (t) => trackFacts(t).forced },
    { id: 'package', header: 'package', importance: 'low', cell: (t) => trackFacts(t).package },
    { id: 'sourceLanguage', header: 'source', importance: 'low', cell: (t) => (t.sourceLanguage ? languageText(t.sourceLanguage) : none) },
    {
      id: 'languageOverride',
      header: 'set',
      importance: 'medium',
      cell: (t) => (t.languageOverride ? <Badge tone="blue">{languageText(t.languageOverride)}</Badge> : none),
    },
    { id: 'effectiveLanguage', header: 'plays as', importance: 'high', cell: (t) => languageText(t.effectiveLanguage) },
    {
      id: 'reported',
      header: '',
      align: 'right',
      importance: 'high',
      // the row's actions in its menu, the design system's action menu
      cell: (t) => (
        <ActionMenu
          size="sm"
          label={actionsFor(trackName(t))}
          items={[
            {
              id: 'language',
              label: 'set language',
              icon: <Languages size={13} />,
              onSelect: () => {
                dialog.clear();
                page.clear();
                setEditing(t);
              },
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div>
      <DataTable
        columns={cols}
        aria-label="tracks"
        popinBelow={TRACKS_POPIN}
        className="kat__fit"
        stickyHeader={false}
        rows={tracks}
        rowKey={(t) => `${t.kind}/${t.ordinal}`}
        dense
        empty={<Nothing title={EMPTY.tracks} />}
      />
      {editing && (
        <TrackLanguageDialog
          track={editing}
          busy={dialog.busy}
          banner={dialog.banner}
          onClose={() => setEditing(null)}
          onSave={(language) => void save(editing, language)}
        />
      )}
    </div>
  );
}

// TrackLanguageDialog sets a track's language: one of the choices, another
// ISO 639-2 code, or as the source says, which clears the one set. One that
// failed keeps the dialog open, as typed, with the failure in it.
function TrackLanguageDialog({
  track,
  busy,
  banner,
  onClose,
  onSave,
}: {
  track: Track;
  busy: boolean;
  banner: ReactNode;
  onClose: () => void;
  onSave: (language: string | null) => void;
}) {
  const [choice, setChoice] = useState(() => choiceOf(track));
  const [typed, setTyped] = useState('');
  const [err, setErr] = useState<string | null>(null);

  function submit() {
    const r = languageToSet(choice, typed);
    if ('error' in r) {
      setErr(r.error);
      return;
    }
    setErr(null);
    onSave(r.language);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`language of ${trackName(track)}`}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            cancel
          </Button>
          <Button size="sm" loading={busy} onClick={submit}>
            save
          </Button>
        </>
      }
    >
      <div className="kat__form">
        {banner}
        <Facts
          aria-label="languages"
          items={[
            { name: 'source language', value: track.sourceLanguage ? languageText(track.sourceLanguage) : null },
            { name: 'set language', value: track.languageOverride ? languageText(track.languageOverride) : null },
            { name: TRACK_WORDS.appliedToPackage, value: TRACK_WORDS.afterReencode },
          ]}
        />
        <Field label="language">
          <Select
            value={choice}
            disabled={busy}
            onChange={(e) => {
              setChoice(e.target.value);
              setErr(null);
            }}
            options={languageOptions(track)}
          />
        </Field>
        {choice === ANOTHER_CODE && (
          <Field label={TRACK_WORDS.codeLabel} error={err ?? undefined}>
            <Input value={typed} maxLength={3} disabled={busy} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
          </Field>
        )}
      </div>
    </Modal>
  );
}
