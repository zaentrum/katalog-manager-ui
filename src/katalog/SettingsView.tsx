import { useState } from 'react';
import { ActionMenu, Table, Button, Text, Modal, Field, Input, Select, Textarea, Badge, Status, Toolbar } from '@nalet/design-system';
import type { TableColumn } from '@nalet/design-system';
import { Plus, Pencil, Trash2, KeyRound, Eraser, RefreshCw } from 'lucide-react';
import { useQuery } from '../lib/useQuery';
import { useGql } from '../lib/gql';
import { fmtTime } from './status';
import { askFirst, isSecretKey, keyFact, secretStatus, settingActions, settingFor, type Setting, type SettingAction } from './settings';
import { Facts } from './Facts';
import { TOASTS, couldnt } from './words';
import { useOutcome } from './useOutcome';
import { CouldntLoad, Loading, ReadFailed } from './States';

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
  const outcome = useOutcome();
  // a delete or a clear, asked first; its failure shows inside the dialog,
  // which closes only where it was done
  const [asking, setAsking] = useState<{ action: 'clear' | 'delete'; setting: Setting } | null>(null);
  const [acting, setActing] = useState(false);

  // a delete or a clear: a toast where it was done, else the banner asked,
  // in the dialog
  async function act(asked: string, done: string, query: string, vars: Record<string, unknown>) {
    setActing(true);
    try {
      await outcome.submit(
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
    } finally {
      setActing(false);
    }
  }

  function confirmed() {
    if (!asking) return;
    const s = asking.setting;
    if (asking.action === 'delete') void act(couldnt('delete', s.key), TOASTS.deleted, `mutation($id:ID!){ deleteSetting(id:$id) }`, { id: s.id });
    else void act(couldnt('clear', s.key), TOASTS.cleared, CLEAR_SECRET, { k: s.key });
  }

  const ICONS: Record<SettingAction, JSX.Element> = {
    set: <KeyRound size={13} />,
    clear: <Eraser size={13} />,
    edit: <Pencil size={13} />,
    delete: <Trash2 size={13} />,
  };
  const pick = (r: Setting, a: SettingAction) => {
    if (a === 'set') setSettingSecret(r.key);
    else if (a === 'edit') setEditing(r);
    else {
      outcome.clear();
      setAsking({ action: a, setting: r });
    }
  };

  // an API key's row has the same menu: its setting is there once it is set
  const pickKey = (key: string, a: SettingAction) => {
    const stored = settingFor(data?.settings ?? [], key);
    if (a === 'set') setSettingSecret(key);
    else if (stored) {
      outcome.clear();
      setAsking({ action: 'clear', setting: stored });
    }
  };

  const cols: TableColumn<Setting>[] = [
    { key: 'key', header: 'key', render: (r) => <span className="kat__mono">{r.key}</span> },
    {
      key: 'valueText',
      header: 'value',
      render: (r) =>
        r.isSecret ? <SecretStatus setting={r} /> : <span className="kat__mono">{r.valueText || '—'}</span>,
    },
    { key: 'valueType', header: 'type', render: (r) => <Badge tone="neutral">{r.valueType}</Badge> },
    { key: 'description', header: 'description', render: (r) => r.description || <span className="kat__muted">—</span> },
    {
      key: 'id',
      header: '',
      align: 'right',
      // a row's actions in its menu, the design system's action menu
      render: (r) => (
        <ActionMenu
          label={`actions for ${r.key}`}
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
          { id: 'new', label: 'new setting', icon: <Plus size={15} />, emphasized: true, onSelect: () => setEditing('new') },
          { id: 'refresh', label: 'refresh', icon: <RefreshCw size={14} />, onSelect: refetch },
        ]}
      />
      {error && data && <ReadFailed error={error} onRetry={refetch} />}
      {error && !data ? (
        <CouldntLoad what="the settings" error={error} onRetry={refetch} />
      ) : loading && !data ? (
        <Loading what="Loading the settings" />
      ) : (
        <Table
          columns={cols}
          rows={data?.settings ?? []}
          rowKey={(r) => r.id}
          dense
          empty={<Text variant="muted">no settings.</Text>}
        />
      )}

      {editing && (
        <EditSetting
          setting={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            refetch();
          }}
        />
      )}
      {settingSecret && (
        <SetSecret
          settingKey={settingSecret}
          onClose={() => setSettingSecret(null)}
          onDone={() => {
            setSettingSecret(null);
            refetch();
          }}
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
              <Button variant="danger" size="sm" loading={acting} onClick={confirmed}>
                {ask.confirm}
              </Button>
            </>
          }
        >
          {outcome.banner}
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
              <Facts facts={[fact]} label={`${k.label}, details`} />
            </div>
            <div className="kat__keyedit">
              <SecretStatus setting={stored} />
              <ActionMenu
                label={`actions for ${k.label}`}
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
function SetSecret({ settingKey, onClose, onDone }: { settingKey: string; onClose: () => void; onDone: () => void }) {
  const gql = useGql();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const outcome = useOutcome();

  async function submit() {
    setBusy(true);
    try {
      await outcome.submit(
        couldnt('set', settingKey),
        async () => {
          await gql(SET_SECRET, { k: settingKey, v: value.trim() });
          return { done: true, text: TOASTS.set };
        },
        onDone,
      );
    } finally {
      setBusy(false);
    }
  }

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
        {outcome.banner}
        <Field label="value" hint="write-only: it is never shown again">
          <Input type="password" value={value} autoComplete="new-password" onChange={(e) => setValue(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function EditSetting({
  setting,
  onClose,
  onDone,
}: {
  setting: Setting | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const gql = useGql();
  const isNew = setting === null;
  const [key, setKey] = useState(setting?.key ?? '');
  const [valueText, setValueText] = useState(setting?.valueText ?? '');
  const [valueType, setValueType] = useState(setting?.valueType ?? 'string');
  const [description, setDescription] = useState(setting?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [keyErr, setKeyErr] = useState<string | null>(null);
  const outcome = useOutcome();
  // a new key that names a credential goes in write-only, as a secret
  const secret = isNew && isSecretKey(key);

  async function submit() {
    if (isNew && !key.trim()) {
      setKeyErr('key is required');
      return;
    }
    setBusy(true);
    setKeyErr(null);
    try {
      await outcome.submit(
        secret ? couldnt('set', key.trim()) : couldnt(isNew ? 'create' : 'save', isNew ? 'the setting' : setting.key),
        async () => {
          if (secret) {
            await gql(SET_SECRET, { k: key.trim(), v: valueText.trim() });
          } else if (isNew) {
            await gql(
              `mutation($k:String!,$v:String!,$t:String,$d:String){ createSetting(key:$k, valueText:$v, valueType:$t, description:$d){ id } }`,
              { k: key, v: valueText, t: valueType, d: description || null },
            );
          } else {
            await gql(
              `mutation($id:ID!,$v:String,$t:String,$d:String){ updateSetting(id:$id, valueText:$v, valueType:$t, description:$d){ id } }`,
              { id: setting.id, v: valueText, t: valueType, d: description || null },
            );
          }
          return { done: true, text: secret ? TOASTS.set : isNew ? TOASTS.created : TOASTS.saved };
        },
        onDone,
      );
    } finally {
      setBusy(false);
    }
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
        {outcome.banner}
        <Field label="key" hint={isNew ? undefined : 'read-only after create'} error={keyErr ?? undefined}>
          <Input value={key} disabled={!isNew} onChange={(e) => setKey(e.target.value)} />
        </Field>
        {secret ? (
          <Field label="value" hint="a secret: write-only, it is never shown again">
            <Input
              type="password"
              value={valueText}
              autoComplete="new-password"
              onChange={(e) => setValueText(e.target.value)}
            />
          </Field>
        ) : (
          <>
            <Field label="value">
              <Input value={valueText} onChange={(e) => setValueText(e.target.value)} />
            </Field>
            <Field label="type">
              <Select value={valueType} onChange={(e) => setValueType(e.target.value)} options={TYPES.map((t) => ({ label: t, value: t }))} />
            </Field>
            <Field label="description">
              <Textarea value={description} rows={2} onChange={(e) => setDescription(e.target.value)} />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}
