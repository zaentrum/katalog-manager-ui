import { useEffect, useRef, useState } from 'react';
import { useAuth } from 'react-oidc-context';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Facts, Heading, TextLink, Toaster, TopBar, UserMenu } from '@nalet/design-system';
import { REASONS } from './katalog/words';
import type { TopBarResultGroup, TopBarSearch } from '@nalet/design-system';
import { ADMIN_ROLE, isAdmin } from './auth/admin';
import { APPS, PRODUCT, REDIRECTS, appKeyOf, returnTo, rootRedirect, type AppKey } from './lib/apps';
import { CONTENT_ID, LAUNCHPAD_URL, deniedFacts, PORTAL_HOME, PORTAL_SETTINGS, SEARCH_LABEL, found, personOf, searchMessage, userMenuLabel, type Launchpad } from './lib/portal';
import { KatalogLayout, NotYet, OpensOnAttention } from './katalog/KatalogLayout';
import { CatalogList } from './katalog/CatalogList';
import { ItemDetail } from './katalog/ItemDetail';
import { MissingView } from './katalog/MissingView';
import { PersonDetail } from './katalog/PersonDetail';
import { NeedsAttention } from './katalog/NeedsAttention';
import { ScanView } from './katalog/ScanView';
import { ActivityView } from './katalog/ActivityView';
import { ProcessingView } from './katalog/ProcessingView';
import { RulesView } from './katalog/RulesView';
import { SettingsView } from './katalog/SettingsView';
import { LeftoversView } from './katalog/LeftoversView';
import { StoragesRoute } from './katalog/StoragesView';
import { BASE, BASE_NOSLASH } from './lib/basepath';
import { Splash } from './Splash';
import './shell.css';

// This one image is deployed twice, mounted at /katalog (catalog) and
// /katalog-manage (catalog admin). The mount selects which app renders: two
// apps from one build.
const APP: AppKey = appKeyOf(BASE_NOSLASH);

// The catalog console: two apps launched from the portal's home page. It
// rides the portal's sign-in (the same client), so it usually loads signed in
// already; signed out, it goes to sign in and comes back to the address it
// was opened at. The design system's top bar is across the top, as the
// portal's shell draws it, and the app's views are under it.
export function App() {
  const auth = useAuth();

  useEffect(() => {
    if (!auth.isLoading && !auth.isAuthenticated && !auth.activeNavigator && !auth.error) {
      void auth.signinRedirect({ state: returnTo(BASE, window.location) });
    }
  }, [auth.isLoading, auth.isAuthenticated, auth.activeNavigator, auth.error]);

  const search = useLaunchpadSearch(auth.user?.access_token);

  if (auth.error) return <Splash message={`sign-in failed: ${auth.error.message}`} />;
  if (!auth.isAuthenticated) return <Splash message="signing you in…" />;

  const person = personOf(auth.user?.profile);
  // The console is for administrators; anyone else gets a page that says so
  // instead of the app. katalog-manager refuses them every operation anyway.
  const admin = isAdmin(auth.user?.access_token);

  return (
    <div className="sh">
      <TopBar
        className="sh__top"
        product={PRODUCT}
        homeHref={PORTAL_HOME}
        app={APPS[APP].name}
        search={search}
        skipTo={CONTENT_ID}
        userMenu={
          <UserMenu
            name={person.name}
            email={person.email}
            label={userMenuLabel(person.name)}
            items={admin ? [{ id: 'settings', label: 'settings', href: PORTAL_SETTINGS }] : []}
            onSignOut={() => void auth.signoutRedirect()}
          />
        }
      />
      {admin ? <Console /> : <ForAdministrators name={person.name} />}
      {/* where every view's toasts appear: what an action did */}
      <Toaster />
    </div>
  );
}

// useLaunchpadSearch is the top bar's search, "search apps": the tiles of
// the portal's launchpad that match the words, read when the console opens.
// Where portal-api doesn't answer, nothing is found, the search says so under
// its field, and the console works on.
function useLaunchpadSearch(token: string | undefined): TopBarSearch {
  const [words, setWords] = useState('');
  const [answer, setAnswer] = useState<Launchpad | null | undefined>(undefined);
  // read once, when the console opens signed in: a renewed token is the same
  // person's
  const bearer = useRef(token);
  bearer.current = token;
  const signedIn = !!token;
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    fetch(LAUNCHPAD_URL, { headers: { Accept: 'application/json', Authorization: `Bearer ${bearer.current}` } })
      .then((res) => (res.ok ? (res.json() as Promise<Launchpad>) : null))
      .then((a) => live && setAnswer(a))
      .catch(() => live && setAnswer(null));
    return () => {
      live = false;
    };
  }, [signedIn]);

  const results: TopBarResultGroup[] = found(answer, words).map(({ space, tiles }) => ({
    title: space,
    results: tiles.map((t) =>
      t.newTab
        ? { id: t.id, label: t.title, onSelect: () => window.open(t.href, '_blank', 'noopener,noreferrer') }
        : { id: t.id, label: t.title, href: t.href },
    ),
  }));
  return { value: words, onChange: setWords, label: SEARCH_LABEL, results, message: searchMessage(answer) };
}

// ForAdministrators stands in for the console when the signed-in user's token
// does not carry the admin role.
function ForAdministrators({ name }: { name: string }) {
  return (
    <main className="sh__denied" id={CONTENT_ID}>
      <Heading level={1} chevron>
        {REASONS.notAllowed}
      </Heading>
      <Facts items={deniedFacts(name, ADMIN_ROLE)} aria-label="access" />
      <TextLink className="sh__denied-link" href={PORTAL_HOME}>
        back to the launchpad
      </TextLink>
    </main>
  );
}

// ToList is the catalog's own address, which was the list of titles: it leads
// to movies, or with type=series to series, with its query.
function ToList() {
  const loc = useLocation();
  return <Navigate to={rootRedirect(loc.search)} replace state={loc.state} />;
}

// Console is the app, catalog or catalog admin by the mount, with its views
// at their addresses (section The two apps and their views).
function Console() {
  return (
    <Routes>
      <Route element={<KatalogLayout app={APP} />}>
        {APP === 'admin' ? (
          <>
            <Route index element={<OpensOnAttention />} />
            <Route path="attention" element={<NeedsAttention />} />
            <Route path="scans" element={<ScanView />} />
            <Route path="activity" element={<ActivityView />} />
            <Route path="processing" element={<ProcessingView />} />
            <Route path="rules" element={<RulesView />} />
            <Route path="leftovers" element={<LeftoversView />} />
            <Route
              path="libraries"
              element={
                <NotYet title="no libraries yet" />
              }
            />
            <Route path="storages" element={<StoragesRoute />} />
            <Route path="settings" element={<SettingsView />} />
          </>
        ) : (
          <>
            <Route index element={<ToList />} />
            <Route path="movies" element={<CatalogList key="movies" view="movies" />} />
            <Route path="series" element={<CatalogList key="series" view="series" />} />
            <Route path="missing" element={<MissingView />} />
            <Route path="other" element={<CatalogList key="other" view="other" />} />
            <Route
              path="collections"
              element={
                <NotYet title="no collections yet" />
              }
            />
            <Route path="item/:id" element={<ItemDetail />} />
            <Route path="person/:id" element={<PersonDetail />} />
          </>
        )}
      </Route>
      {APP === 'admin' &&
        Object.entries(REDIRECTS).map(([from, to]) => <Route key={from} path={from} element={<Navigate to={`/${to}`} replace />} />)}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
