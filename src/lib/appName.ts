// The console's two apps, by the names their tiles carry on the portal's home
// page. The app's own heading and its name in its top bar are the same words
// (H.C8: "catalog admin", 13 characters, so it fits the narrowest tile).
export const CATALOG = 'katalog';
export const CATALOG_ADMIN = 'catalog admin';

// appName is the name of the app this console runs as: catalog admin where it
// is mounted for scans, processing, rules and settings, the catalog elsewhere.
export function appName(manage: boolean): string {
  return manage ? CATALOG_ADMIN : CATALOG;
}
