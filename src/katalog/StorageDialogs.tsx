import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button, Checkbox, Facts, Field, Input, KeepCase, Modal, Select } from '@nalet/design-system';
import { Trash2 } from 'lucide-react';
import { sendsOnEnter } from './keys';
import { AskFailed } from './AskFailed';
import { fmtCount } from './numbers';
import { PASS_PLAN_Q, STAY, bytesText, changesOf, formOf, leaveFreeOf, type PassPlan, type Storage, type StorageChange, type StorageForm } from './storages';
import { useAsked } from './useAsked';
import { MOVE_WORDS as M, STORAGE_WORDS as W } from './words';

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

// PassPlanFacts is what the storage's finished titles going to the storage to
// would come to. Its place is held while it is asked.
function PassPlanFacts({ name, to }: { name: string; to: string }) {
  const { data, error, retry } = useAsked<{ storage: { passPlan: PassPlan | null } | null }>(PASS_PLAN_Q, { name, to });
  if (error) return <AskFailed what="the finished titles" error={error} onRetry={retry} />;
  const plan = data?.storage?.passPlan;
  return (
    <div aria-live="polite" aria-busy={!data || undefined}>
      <Facts
        aria-label={M.finishedTitles}
        items={[
          { name: M.titles, value: plan ? fmtCount(plan.titles) : null },
          { name: M.size, value: plan ? bytesText(plan.sizeBytes) : null },
          { name: M.free, value: plan ? bytesText(plan.freeBytes) : null },
          { name: M.fits, value: !plan ? null : plan.fits ? M.yes : <span className="kat__warn">{M.no}</span> },
        ]}
      />
    </div>
  );
}

// EditStorageDialog is edit: new titles, what stays free, what new titles do
// while it is full and where its finished titles go. others: the other
// storages' names; targets: those its finished titles can go to. A save sends
// what differs from the storage the dialog opened with; null for nothing.
export function EditStorageDialog({
  storage,
  others,
  targets,
  busy,
  banner,
  onClose,
  onSave,
}: DialogProps & { storage: Storage; others: string[]; targets: string[]; onSave: (change: StorageChange | null) => void }) {
  // the storage as the dialog opened: the list is read again meanwhile
  const [was] = useState(storage);
  const [form, setForm] = useState<StorageForm>(() => formOf(storage));
  const [bad, setBad] = useState(false);
  // a chosen value that is no choice any more goes back to the one the dialog
  // opened with, so that nothing is sent of it; where that one is no choice
  // either, new titles wait and finished ones stay
  const opened = formOf(was);
  const waits = ['wait', ...others];
  const goes = [STAY, ...targets];
  if (!waits.includes(form.whenFull)) setForm({ ...form, whenFull: waits.includes(opened.whenFull) ? opened.whenFull : 'wait' });
  else if (form.finishedTo && !goes.includes(form.finishedTo)) setForm({ ...form, finishedTo: opened.finishedTo && goes.includes(opened.finishedTo) ? opened.finishedTo : STAY });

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
        <Field label={W.leavesFree} error={bad ? W.leaveFreeRange : undefined}>
          {/* text, not a number field: that one reads 2,5 as 25 */}
          <Input
            inputMode="numeric"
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
        {form.finishedTo && (
          <Field label={M.finishedTitles}>
            <Select
              value={form.finishedTo}
              options={[{ label: M.stay, value: STAY }, ...targets.map((name) => ({ label: name, value: name }))]}
              disabled={busy}
              onChange={(e) => setForm({ ...form, finishedTo: e.target.value })}
            />
          </Field>
        )}
        {/* what would go: for another storage than the one it opened with */}
        {form.finishedTo && form.finishedTo !== STAY && form.finishedTo !== was.finishedTo && <PassPlanFacts name={was.name} to={form.finishedTo} />}
        {banner}
      </div>
    </Modal>
  );
}

// AddStorageDialog is add storage: the mounted volume that becomes one.
export function AddStorageDialog({ volumes, busy, banner, onClose, onAdd }: DialogProps & { volumes: string[]; onAdd: (volume: string) => void }) {
  // the first one is chosen as the dialog opens, and only then: a chosen one
  // that is gone leaves nothing chosen, never another
  const [chosen, setChosen] = useState(volumes[0] ?? '');
  if (chosen && !volumes.includes(chosen)) setChosen('');
  const options = volumes.map((v) => ({ label: v, value: v }));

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
          {/* with none chosen a select would show its first option */}
          <Select value={chosen} options={chosen ? options : [{ label: '—', value: '' }, ...options]} disabled={busy} onChange={(e) => setChosen(e.target.value)} />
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
