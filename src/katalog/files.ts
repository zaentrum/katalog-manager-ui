// Where a file lies, as the console says it (K.C39): the storage's name and the
// path within it, never the path inside a container. No React, so `npm test`
// runs it under node as it is.
import { FILE_WORDS as W } from './words.ts';

/** Where the platform mounts the media volume, the storage `media`. */
const MEDIA_MOUNT = '/var/lib/katalog';

export interface Place {
  /** null for a path that lies on no storage */
  storage: string | null;
  /** within the storage, without a leading slash; whole on none */
  path: string;
}

/** The place of a file, from what katalog-manager says of it. One that does not
 *  say storage and storagePath leaves them undefined: then the media mount
 *  alone is read off the path, and any other path stands whole, on no storage. */
export function placeOf(path: string, storage?: string | null, storagePath?: string | null): Place {
  if (typeof storagePath === 'string') return { storage: storage ?? null, path: storagePath };
  if (path === MEDIA_MOUNT || path.startsWith(`${MEDIA_MOUNT}/`)) return { storage: 'media', path: path.slice(MEDIA_MOUNT.length + 1) };
  return { storage: null, path };
}

/** A place where one text has to do for both, as a library's folder is
 *  written: media:/movies/…; a path on no storage as it is. */
export function oneText(p: Place): string {
  return p.storage === null ? p.path : `${p.storage}:/${p.path}`;
}

/** The kind of a title's file. The catalog's "original" is the row of an
 *  original that is deleted: the title's original is "primary", or none. */
export function fileKind(kind: string | null | undefined): string {
  switch (kind ?? 'primary') {
    case 'primary':
      return W.original;
    case 'original':
      return W.deletedOriginal;
    case 'packaged':
      return W.package;
    case 'trailer':
      return W.trailer;
    default:
      return W.other;
  }
}

/** True for the refusal of a katalog-manager that does not say a file's storage
 *  and the path within it. */
export function noPlaces(error: string | null | undefined): boolean {
  return (
    !!error &&
    /Cannot query field "(storage|storagePath|sourceStorage|sourceStoragePath|unreadFolders)" on type "(PlaybackAsset|ItemDiagnostics|Leftover|LeftoverPage|LeftoverRemoval)"/.test(error)
  );
}

/** A query as such a katalog-manager takes it. */
export function withoutPlaces(query: string): string {
  return query.replace(/ (storage|storagePath|sourceStorage|sourceStoragePath|unreadFolders)\b/g, '');
}

type Ask = <T>(query: string, variables?: Record<string, unknown>) => Promise<T>;

/** Sends a query, and sends it again without the places where the server
 *  refuses them: it refused the query as a whole, so nothing of it was done,
 *  a mutation neither. */
export async function askPlaced<T>(gql: Ask, query: string, variables: Record<string, unknown>): Promise<T> {
  try {
    return await gql<T>(query, variables);
  } catch (e) {
    if (!noPlaces(e instanceof Error ? e.message : String(e))) throw e;
    return gql<T>(withoutPlaces(query), variables);
  }
}
