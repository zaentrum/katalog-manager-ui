import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button, Checkbox, Facts, Field, Input, KeepCase, Modal, Select } from '@nalet/design-system';
import { Trash2 } from 'lucide-react';
import { sendsOnEnter } from './keys';
import { changesOf, formOf, leaveFreeOf, type Storage, type StorageChange, type StorageForm } from './storages';
import { FIELD_ACTIONS, STORAGE_WORDS as W } from './words';

// The dialogs of the view storages. What is typed lives here for as long as a
// dialog is open; a refusal stands in it, what was typed kept.

interface DialogProps {
  busy: boolean;
  banner: ReactNode;
  onClose: () => void;
}

const cancel = (onClose: () => void) => (
  <Button variant="ghost" size="sm" onClick={onClose}>
    {W.cancel}
  </Button>
);

// EditStorageDialog is edit: new titles, what stays free and what new titles
// do while it is full. others: the other storages' names. A save sends what
// differs from the storage the dialog opened with; null for nothing.
export function EditStorageDialog({
  storage,
  others,
  busy,
  banner,
  onClose,
  onSave,
}: DialogProps & { storage: Storage; others: string[]; onSave: (change: StorageChange | null) => void }) {
  // the storage as the dialog opened: the list is read again meanwhile
  const [was] = useState(storage);
  const [form, setForm] = useState<StorageForm>(() => formOf(storage));
  const [bad, setBad] = useState(false);

  function save() {
    const whole = leaveFreeOf(form.leaveFree) !== null;
    setBad(!whole);
    if (whole && !busy) onSave(changesOf(was, form));
  }
  const enterSaves = (e: KeyboardEvent<HTMLElement>) => {
    if (!sendsOnEnter(e.nativeEvent, busy)) return;
    e.preventDefault();
    save();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={W.edit}
      footer={
        <>
          {cancel(onClose)}
          <Button size="sm" loading={busy} onClick={save}>
            {W.save}
          </Button>
        </>
      }
    >
      <div className="kat__form">
        <Facts items={[{ name: W.name, value: <KeepCase>{was.name}</KeepCase> }]} aria-label={W.storage} />
        {/* one storage always takes the new titles: it is given to another,
            never taken away */}
        <Checkbox
          label={W.newTitles}
          checked={form.newTitles}
          disabled={!!was.newTitles || busy}
          onChange={(e) => setForm({ ...form, newTitles: e.target.checked })}
        />
        <Field label={W.leavesFree} error={bad ? FIELD_ACTIONS.notANumber : undefined}>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={50}
            step={1}
            trailing="%"
            value={form.leaveFree}
            disabled={busy}
            onChange={(e) => setForm({ ...form, leaveFree: e.target.value })}
            onKeyDown={enterSaves}
          />
        </Field>
        <Field label={W.whenFull}>
          <Select
            value={form.whenFull}
            options={[{ label: W.wait, value: 'wait' }, ...others.map((name) => ({ label: name, value: name }))]}
            disabled={busy}
            onChange={(e) => setForm({ ...form, whenFull: e.target.value })}
          />
        </Field>
        {banner}
      </div>
    </Modal>
  );
}

// AddStorageDialog is add storage: the mounted volume that becomes one.
export function AddStorageDialog({ volumes, busy, banner, onClose, onAdd }: DialogProps & { volumes: string[]; onAdd: (volume: string) => void }) {
  const [volume, setVolume] = useState(volumes[0] ?? '');
  // a volume that was refused stays chosen; one that is gone is not
  const chosen = volumes.includes(volume) ? volume : (volumes[0] ?? '');

  return (
    <Modal
      open
      onClose={onClose}
      title={W.addStorage}
      footer={
        <>
          {cancel(onClose)}
          <Button size="sm" loading={busy} disabled={!chosen} onClick={() => onAdd(chosen)}>
            {W.addStorage}
          </Button>
        </>
      }
    >
      <div className="kat__form">
        <Field label={W.volume}>
          <Select value={chosen} options={volumes.map((v) => ({ label: v, value: v }))} disabled={busy} onChange={(e) => setVolume(e.target.value)} />
        </Field>
        {banner}
      </div>
    </Modal>
  );
}

// RemoveStorageDialog is the question before a storage is removed.
export function RemoveStorageDialog({ storage, busy, banner, onClose, onRemove }: DialogProps & { storage: Storage; onRemove: () => void }) {
  return (
    <Modal
      open
      onClose={onClose}
      title={W.removeStorage}
      footer={
        <>
          {cancel(onClose)}
          <Button size="sm" variant="danger" className="kat__btn-destroy" loading={busy} onClick={onRemove}>
            <Trash2 size={13} /> {W.remove}
          </Button>
        </>
      }
    >
      <div className="kat__form">
        <Facts items={[{ name: W.name, value: <KeepCase>{storage.name}</KeepCase> }]} aria-label={W.storage} />
        {banner}
      </div>
    </Modal>
  );
}
