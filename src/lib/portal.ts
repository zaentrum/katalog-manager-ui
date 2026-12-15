// What the top bar takes from portal-api, as the portal's shell does (H.C2,
// H.C11): the person, the user menu, and the search “search apps…” over the
// tiles the admin may open, GET /api/portal/launchpad. Pure, so npm test runs
// it under node.

// Where the product's name leads: the portal's home page.
export const PORTAL_HOME = '/portal/';
// Where the user menu's settings lead: the portal's settings space.
export const PORTAL_SETTINGS = '/portal/spaces/settings';
// The launchpad's answer, from portal-api with the admin's own sign-in.
export const LAUNCHPAD_URL = '/api/portal/launchpad';

// What the page for a user without the admin role states, as facts: who is
// signed in (no value where the token names nobody) and the role that is
// missing.
export function deniedFacts(name: string, role: string): { name: string; value: string | null }[] {
  return [
    { name: 'signed in as', value: name === 'you' ? null : name },
    { name: 'missing role', value: role },
  ];
}

// The search's name; the bar's placeholder is the name with an ellipsis.
export const SEARCH_LABEL = 'search apps';

// What the search says under its field where the launchpad could not be read.
export const SEARCH_UNREACHABLE = 'Can’t reach the portal.';

// The element every view's content stands in: where the top bar's skip link
// moves the focus to.
export const CONTENT_ID = 'kat-content';

// searchMessage is the sentence under the search: only where the launchpad's
// read came back without an answer (null). While it is still being read
// (undefined) and where it was read, the search has nothing to say.
export function searchMessage(answer: Launchpad | null | undefined): string | undefined {
  return answer === null ? SEARCH_UNREACHABLE : undefined;
}

// ---- the person

export interface Person {
  name: string;
  // email: left out where the account has none, and where it is the name.
  email?: string;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

// personOf is who is signed in, as the portal's bar says it: the name as the
// person writes it, else the account's name, else the email address, the
// address under it unless it is the name.
export function personOf(claims: { name?: unknown; preferred_username?: unknown; email?: unknown } | null | undefined): Person {
  const email = text(claims?.email);
  const name = text(claims?.name) || text(claims?.preferred_username) || email || 'you';
  return email && email.toLowerCase() !== name.toLowerCase() ? { name, email } : { name };
}

// userMenuLabel is what the avatar's button is called to a screen reader.
export function userMenuLabel(name: string): string {
  return `${name}, user menu`;
}

// ---- the search

export interface LaunchTile {
  key: string;
  title: string;
  description?: string;
  href: string;
  open?: string;
  disabled?: boolean;
}

export interface LaunchSpace {
  key: string;
  title?: string;
  tiles?: LaunchTile[] | null;
}

export interface Launchpad {
  spaces?: LaunchSpace[] | null;
}

// A tile the search found: under its space's name, opened at its address, in
// a new tab where the registry opens it so.
export interface Found {
  space: string;
  tiles: { id: string; title: string; href: string; newTab: boolean }[];
}

// matches says whether a tile stays while the search holds words: its name or
// its description holds them, whatever its case, as on the portal.
export function matches(tile: { title: string; description?: string }, words: string): boolean {
  const looked = words.trim().toLowerCase();
  if (!looked) return true;
  return `${tile.title} ${tile.description ?? ''}`.trim().toLowerCase().includes(looked);
}

// found is what the search finds in the launchpad's answer: for each space, in
// its order, the tiles that can be opened and match the words; no space that
// has none, and nothing for no words.
export function found(answer: Launchpad | null | undefined, words: string): Found[] {
  if (!words.trim()) return [];
  return (answer?.spaces ?? [])
    .map((space) => ({
      space: space.title?.trim() || space.key,
      tiles: (space.tiles ?? [])
        .filter((t) => !t.disabled && !!t.href && matches(t, words))
        .map((t) => ({ id: `${space.key}/${t.key}`, title: t.title, href: t.href, newTab: t.open === 'newtab' })),
    }))
    .filter((g) => g.tiles.length > 0);
}
