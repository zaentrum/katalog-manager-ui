// Pure helpers for the settings tab: no React, no DOM, so `npm test` runs
// them under node as they are.

/** A setting as katalog-manager's settings query gives it. A secret one (an
 *  API key, a token, a password) is write-only: valueText is null, isSet says
 *  whether it has a value, and setSecretSetting / clearSecretSetting change
 *  it. */
export interface Setting {
  id: string;
  key: string;
  valueText: string | null;
  valueType: string;
  description: string | null;
  isSecret: boolean;
  isSet: boolean;
  updatedAt: string | null;
}

// What katalog-manager takes for a secret (model/settings.go): the keys it
// reads as API keys, and any key that names a credential.
const SECRET_KEYS = ['tmdb.api_key', 'omdb.api_key', 'fanart.api_key', 'fanart.client_key'];
const SECRET_WORDS = /secret|token|passw(or)?d|credential|api[._-]?key/i;
const SECRET_KEY_SUFFIX = /(^|[._-])key$/i;

/** True when katalog-manager will take key for a secret. For a stored
 *  setting the server says so itself (isSecret); this tells apart a key
 *  typed into the new-setting form, so its value goes in write-only. */
export function isSecretKey(key: string): boolean {
  const k = key.trim();
  return SECRET_KEYS.includes(k) || SECRET_WORDS.test(k) || SECRET_KEY_SUFFIX.test(k);
}

/** What a secret's status reads; a secret never stored is not set. */
export function secretStatus(s: { isSet: boolean } | null | undefined): 'set' | 'not set' {
  return s?.isSet ? 'set' : 'not set';
}

/** The setting stored under key, if any. */
export function settingFor<S extends { key: string }>(settings: readonly S[], key: string): S | null {
  return settings.find((s) => s.key === key) ?? null;
}

// The actions of a setting's row, in its menu: a secret is set, and cleared
// where it is set; any other setting is edited or deleted. Deleting and
// clearing ask first.
export type SettingAction = 'set' | 'clear' | 'edit' | 'delete';

export function settingActions(s: Pick<Setting, 'isSecret' | 'isSet'>): { id: SettingAction; label: string; danger?: boolean }[] {
  return s.isSecret
    ? [{ id: 'set', label: 'set' }, ...(s.isSet ? [{ id: 'clear' as const, label: 'clear', danger: true }] : [])]
    : [
        { id: 'edit', label: 'edit' },
        { id: 'delete', label: 'delete', danger: true },
      ];
}

// What asking first says, before a setting is deleted or cleared: the
// dialog's title is the action and the setting's name, and its button the
// action; no paragraph.
export function askFirst(action: 'clear' | 'delete', key: string): { title: string; confirm: string } {
  return { title: `${action} ${key}`, confirm: action };
}

// A key row's one fact besides its status: when it was last set, or, where
// it is not set, what stands in its place. The time comes in as the view
// draws it, the design system's date cell (a dash where unknown).
export function keyFact<T>(s: { isSet: boolean } | null | undefined, updated: T): { name: string; value: T | 'built-in' } {
  return s?.isSet ? { name: 'updated', value: updated } : { name: 'default', value: 'built-in' };
}
