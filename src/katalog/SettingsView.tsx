import { useState, type ReactNode } from 'react';
import { ActionMenu, DataTable, Facts, Button, Text, Modal, Field, Input, Select, Textarea, Badge, Status, Toolbar } from '@nalet/design-system';
import type { DataTableColumn } from '@nalet/design-system';
import { SETTINGS_POPIN } from './tables';
import { Plus, Pencil, Trash2, KeyRound, Eraser, RefreshCw } from 'lucide-react';
import { useQuery } from '../lib/useQuery';
import { useGql } from '../lib/gql';
import { fmtTime } from './status';
import { askFirst, isSecretKey, keyFact, secretStatus, settingActions, settingFor, type Setting, type SettingAction } from './settings';
import { EMPTY, TOASTS, actionsFor, couldnt } from './words';
import { useDialog, useOutcome } from './useOutcome';
import { CouldntLoad, Loading, Nothing, ReadFailed } from './States';

const Q = `{ settings { id key valueText valueType description isSecret isSet updatedAt } }`;
const TYPES = ['string', 'list_csv', 'bool', 'int', 'float'];

// A secret setting is write-only: katalog-manager never returns its value, so
// the console shows only whether it is set, and sets or clears it.
const SET_SECRET = `mutation($k:String!,$v:String!){ setSecretSetting(key:$k, value:$v){ id } }`;
const CLEAR_SECRET = `mutation($k:String!){ clearSecretSetting(key:$k) }`;

// Enrichment API keys, editable as first-class settings. Stored in the settings
// table under these keys; the server resolves them per enrichment call, so a
// save takes effect on the next enrichment, no restart. A cleared key falls
// back to the built-in default.
const API_KEYS: { key: string; label: string }[] = [
  { key: 'tmdb.api_key', label: 'TMDB api key' },
  { key: 'omdb.api_key', label: 'OMDb api key' },
  { key: 'fanart.api_key', label: 'fanart.tv project key' },
  { key: 'fanart.client_key', label: 'fanart.tv personal key' },
];

// A secret's status, "set" or "not set" from the fixed list.
function SecretStatus({ setting }: { setting: Setting | null }) {
  return <Status state={setting?.isSet ? 'success' : 'neutral'} text={secretStatus(setting)} />;
}

export function SettingsView() {
  const gql = useGql();
  const { data, loading, error, refetch } = useQuery<{ settings: Setting[] }>(Q);
  const [editing, setEditing] = useState<Setting | 'new' | null>(null);
  const [settingSecret, setSettingSecret] = useState<string | null>(null);
  // the page's own banner: where a dialog's send fails after the dialog was left
  const page = useOutcome();
  // a delete or a clear, asked first; its failure shows inside the dialog,
  // which closes only where it was done
  const [asking, setAsking] = useState<{ action: 'clear' | 'delete'; setting: Setting } | null>(null);
  // every dialog's send is the view's (one mechanism): its busy flag, so a
  // dialog left and opened again shows the send under way, and its failure,
  // the dialog's while it is open and the page's once it was left
  const askDialog = useDialog(!!asking, page.sink, `${asking?.action ?? 'ask'} ${asking?.setting.id ?? ''}`, () => {
    setAsking(null);
    refetch();
  });
  const editDialog = useDialog(!!editing, page.sink, `edit setting ${editing === 'new' ? 'new' : (editing?.id ?? '')}`, () => {
    setEditing(null);
    refetch();
  });
  const secretDialog = useDialog(!!settingSecret, page.sink, `set key ${settingSecret ?? ''}`, () => {
    setSettingSecret(null);
    refetch();
  });

  // a delete or a clear: a toast where it was done, else the banner asked,
  // in the dialog
  async function act(asked: string, done: string, query: string, vars: Record<string, unknown>) {
    await askDialog.send(
      asked,
      async () => {
        await gql(query, vars);
        return { done: true, text: done };
      },
      () => {
        setAsking(null);
        refetch();
      },
    );
  }

  function confirmed() {
    if (!asking) return;
    const s = asking.setting;
    if (asking.action === 'delete') void act(couldnt('delete', s.key), TOASTS.deleted, `mutation($id:ID!){ deleteSetting(id:$id) }`, { id: s.id });
    else void act(couldnt('clear', s.key), TOASTS.cleared, CLEAR_SECRET, { k: s.key });
  }

  // a new or edited setting, or a secret one (a credential's key goes in write-only)
  async function saveSetting(setting: Setting | null, v: { key: string; valueText: string; valueType: string; description: string }) {
    const isNew = setting === null;
    const secret = isNew && isSecretKey(v.key);
    await editDialog.send(
      secret ? couldnt('set', v.key.trim()) : couldnt(isNew ? 'create' : 'save', isNew ? 'the setting' : setting.key),
      async () => {
        if (secret) {
          await gql(SET_SECRET, { k: v.key.trim(), v: v.valueText.trim() });
        } else if (isNew) {
          await gql(
            `mutation($k:String!,$v:String!,$t:String,$d:String){ createSetting(key:$k, valueText:$v, valueType:$t, description:$d){ id } }`,
            { k: v.key, v: v.valueText, t: v.valueType, d: v.description || null },
          );
        } else {
          await gql(
            `mutation($id:ID!,$v:String,$t:String,$d:String){ updateSetting(id:$id, valueText:$v, valueType:$t, description:$d){ id } }`,
            { id: setting.id, v: v.valueText, t: v.valueType, d: v.description || null },
          );
        }
        return { done: true, text: secret ? TOASTS.set : isNew ? TOASTS.created : TOASTS.saved };
      },
      () => {
        setEditing(null);
        refetch();
      },
    );
  }

  // a key's value, set from the table
  async function saveSecret(key: string, value: string) {
    await secretDialog.send(
      couldnt('set', key),
      async () => {
        await gql(SET_SECRET, { k: key, v: value.trim() });
        return { done: true, text: TOASTS.set };
      },
      () => {
        setSettingSecret(null);
        refetch();
      },
    );
  }

  const ICONS: Record<SettingAction, JSX.Element> = {
    set: <KeyRound size={13} />,
    clear: <Eraser size={13} />,
    edit: <Pencil size={13} />,
    delete: <Trash2 size={13} />,
  };
  const openSecret = (key: string) => {
    secretDialog.clear();
    page.clear();
    setSettingSecret(key);
  };
  const openEdit = (s: Setting | 'new') => {
    editDialog.clear();
    page.clear();
    setEditing(s);
  };
  const openAsk = (action: 'clear' | 'delete', setting: Setting) => {
    askDialog.clear();
    page.clear();
    setAsking({ action, setting });
  };
  const pick = (r: Setting, a: SettingAction) => {
    if (a === 'set') openSecret(r.key);
    else if (a === 'edit') openEdit(r);
    else openAsk(a, r);
  };

  // an API key's row has the same menu: its setting is there once it is set
  const pickKey = (key: string, a: SettingAction) => {
    const stored = settingFor(data?.settings ?? [], key);
    if (a === 'set') openSecret(key);
    else if (stored) openAsk('clear', stored);
  };

  // description and type drop under the key as the table narrows (SETTINGS_POPIN)
  const cols: DataTableColumn<Setting>[] = [
    { id: 'key', header: 'key', importance: 'high', cell: (r) => <span className="kat__mono kat__break">{r.key}</span> },
    {
      id: 'valueText',
      header: 'value',
      importance: 'high',
      cell: (r) =>
        r.isSecret ? <SecretStatus setting={r} /> : <span className="kat__mono kat__break">{r.valueText || '—'}</span>,
    },
    { id: 'valueType', header: 'type', importance: 'medium', cell: (r) => <Badge tone="neutral">{r.valueType}</Badge> },
    { id: 'description', header: 'description', importance: 'low', cell: (r) => (r.description ? <span className="kat__break">{r.description}</span> : <span className="kat__muted">—</span>) },
    {
      id: 'id',
      header: '',
      align: 'right',
      importance: 'high',
      // a row's actions in its menu, the design system's action menu
      cell: (r) => (
        <ActionMenu
          label={actionsFor(r.key)}
          size="sm"
          items={settingActions(r).map((a) => ({ id: a.id, label: a.label, icon: ICONS[a.id], danger: a.danger, onSelect: () => pick(r, a.id) }))}
        />
      ),
    },
  ];

  const ask = asking && askFirst(asking.action, asking.setting.key);

  return (
    <div className="kat__view">
      <ApiKeysPanel settings={data?.settings ?? []} icons={ICONS} onPick={pickKey} />

      <Toolbar
        label="settings"
        actions={[
          { id: 'new', label: 'new setting', icon: <Plus size={15} />, emphasized: true, onSelect: () => openEdit('new') },
          { id: 'refresh', label: 'refresh', icon: <RefreshCw size={14} />, onSelect: refetch },
        ]}
      />
      {page.banner}
      {error && data && <ReadFailed what="the settings" error={error} onRetry={refetch} />}
      {error && !data ? (
        <CouldntLoad what="the settings" error={error} onRetry={refetch} />
      ) : loading && !data ? (
        <Loading what="Loading the settings" />
      ) : (
        <DataTable
          columns={cols}
          rows={data?.settings ?? []}
          rowKey={(r) => r.id}
          aria-label="settings"
          popinBelow={SETTINGS_POPIN}
          dense
          empty={<Nothing title={EMPTY.settings} />}
        />
      )}

      {editing && (
        <EditSetting
          setting={editing === 'new' ? null : editing}
          busy={editDialog.busy}
          banner={editDialog.banner}
          onClose={() => setEditing(null)}
          onSend={(v) => void saveSetting(editing === 'new' ? null : editing, v)}
        />
      )}
      {settingSecret && (
        <SetSecret
          settingKey={settingSecret}
          busy={secretDialog.busy}
          banner={secretDialog.banner}
          onClose={() => setSettingSecret(null)}
          onSend={(value) => void saveSecret(settingSecret, value)}
        />
      )}
      {ask && (
        <Modal
          open
          onClose={() => setAsking(null)}
          title={ask.title}
          footer={
            <>
              <Button variant="ghost" size="sm" onClick={() => setAsking(null)}>
                cancel
              </Button>
              <Button variant="danger" size="sm" loading={askDialog.busy} onClick={confirmed}>
                {ask.confirm}
              </Button>
            </>
          }
        >
          {askDialog.banner}
        </Modal>
      )}
    </div>
  );
}

// ApiKeysPanel lists the enrichment provider keys. A key is never shown,
// only its status, "set" or "not set"; its row has the menu of every other
// settings row: set (a new key replaces the one set) and, once set, clear,
// which asks first. Keys are read per enrichment call, so a change applies
// at once.
function ApiKeysPanel({
  settings,
  icons,
  onPick,
}: {
  settings: Setting[];
  icons: Record<SettingAction, JSX.Element>;
  onPick: (key: string, action: SettingAction) => void;
}) {
  return (
    <div className="kat__panel">
      <div className="kat__panelhead">
        <KeyRound size={15} />
        <Text variant="ui">api keys</Text>
      </div>
      {API_KEYS.map((k) => {
        const stored = settingFor(settings, k.key);
        const fact = keyFact(stored, fmtTime(stored?.updatedAt));
        return (
          <div className="kat__keyrow" key={k.key}>
            <div className="kat__keymeta">
              <span className="kat__mono">{k.label}</span>
              <Facts items={[fact]} aria-label={`${k.label}, details`} />
            </div>
            <div className="kat__keyedit">
              <SecretStatus setting={stored} />
              <ActionMenu
                label={actionsFor(k.label)}
                size="sm"
                items={settingActions({ isSecret: true, isSet: !!stored?.isSet }).map((a) => ({
                  id: a.id,
                  label: a.label,
                  icon: icons[a.id],
                  danger: a.danger,
                  onSelect: () => onPick(k.key, a.id),
                }))}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// SetSecret sets a secret setting from the table: a value typed in, never one
// read back.
// Where it fails, the dialog stays open with its failure in it.
function SetSecret({
  settingKey,
  busy,
  banner,
  onClose,
  onSend,
}: {
  settingKey: string;
  busy: boolean;
  banner: ReactNode;
  onClose: () => void;
  onSend: (value: string) => void;
}) {
  const [value, setValue] = useState('');
  const submit = () => onSend(value);

  return (
    <Modal
      open
      onClose={onClose}
      title={`set ${settingKey}`}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            cancel
          </Button>
          <Button size="sm" loading={busy} disabled={!value.trim()} onClick={submit}>
            set
          </Button>
        </>
      }
    >
      <div className="kat__form">
        {banner}
        <Field label="value">
          <Input type="password" value={value} disabled={busy} autoComplete="new-password" onChange={(e) => setValue(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function EditSetting({
  setting,
  busy,
  banner,
  onClose,
  onSend,
}: {
  setting: Setting | null;
  busy: boolean;
  banner: ReactNode;
  onClose: () => void;
  onSend: (v: { key: string; valueText: string; valueType: string; description: string }) => void;
}) {
  const isNew = setting === null;
  const [key, setKey] = useState(setting?.key ?? '');
  const [valueText, setValueText] = useState(setting?.valueText ?? '');
  const [valueType, setValueType] = useState(setting?.valueType ?? 'string');
  const [description, setDescription] = useState(setting?.description ?? '');
  const [keyErr, setKeyErr] = useState<string | null>(null);
  // a new key that names a credential goes in write-only, as a secret
  const secret = isNew && isSecretKey(key);

  function submit() {
    if (isNew && !key.trim()) {
      setKeyErr('key is required');
      return;
    }
    setKeyErr(null);
    onSend({ key, valueText, valueType, description });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? 'new setting' : `edit ${setting.key}`}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            cancel
          </Button>
          <Button size="sm" loading={busy} disabled={secret && !valueText.trim()} onClick={submit}>
            save
          </Button>
        </>
      }
    >
      <div className="kat__form">
        {banner}
        <Field label="key" error={keyErr ?? undefined}>
          <Input value={key} disabled={!isNew || busy} onChange={(e) => setKey(e.target.value)} />
        </Field>
        {secret ? (
          <Field label="value">
            <Input
              type="password"
              value={valueText}
              disabled={busy}
              autoComplete="new-password"
              onChange={(e) => setValueText(e.target.value)}
            />
          </Field>
        ) : (
          <>
            <Field label="value">
              <Input value={valueText} disabled={busy} onChange={(e) => setValueText(e.target.value)} />
            </Field>
            <Field label="type">
              <Select value={valueType} disabled={busy} onChange={(e) => setValueType(e.target.value)} options={TYPES.map((t) => ({ label: t, value: t }))} />
            </Field>
            <Field label="description">
              <Textarea value={description} rows={2} disabled={busy} onChange={(e) => setDescription(e.target.value)} />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}
