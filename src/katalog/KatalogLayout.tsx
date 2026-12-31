import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppLayout, EmptyState, Heading, Icon, Spinner, Text } from '@nalet/design-system';
import type { SideNavGroup } from '@nalet/design-system';
import { Activity, CircleDashed, Film,FolderSearch, FolderX, Folders, HardDrive, Layers, ListChecks, Settings, Shapes, TriangleAlert, Tv, Workflow, type LucideIcon } from 'lucide-react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { APPS, VIEWS, attentionCount, attentionNav, handOverOf, hrefOf, openingView, viewAt, viewsOf, windowTitle, type AppKey, type ListView, type View } from '../lib/apps';
import { debounced, useCatalogStream } from '../lib/stream';
import { BASE_NOSLASH, stripBase } from '../lib/basepath';
import { useGql } from '../lib/gql';
import { CONTENT_ID } from '../lib/portal';
import { COUNTS_Q, COUNT_EVERY_MS, countsOf, type Counts } from './attention';
import { CHECKS_COUNT, noChecks, noMatching } from './checks';
import { aboveFollows, failureText } from './outcome';
import { OTHER_COUNT_Q } from './titles';
import { AboveViews, useOutcome } from './useOutcome';
import { useStoragesPage, type StoragesPageState } from './useStoragesPage';
import './katalog.css';

const ICONS: Record<View['icon'], LucideIcon> = {
  film: Film,
  tv: Tv,
  'circle-dashed': CircleDashed,
  shapes: Shapes,
  layers: Layers,
  'triangle-alert': TriangleAlert,
  'folder-search': FolderSearch,
  activity: Activity,
  workflow: Workflow,
  'list-checks': ListChecks,
  'folder-x': FolderX,
  folders: Folders,
  'hard-drive': HardDrive,
  settings: Settings,
};

// What the layout holds for the views under it: the name of the one thing a
// page is about, for the window's title, and needs attention's counts.
interface LayoutContext {
  setThing: (name: string | null) => void;
  setPageView: (view: ListView | null) => void;
  counts: Partial<Counts> | undefined;
  // reads the counts again now, after an action that can change them
  rereadCounts: () => void;
  // whether catalog admin has the page storages
  storages: StoragesPageState;
}
const NO_STORAGES: StoragesPageState = { page: 'off', error: '', again: () => {} };
const Context = createContext<LayoutContext>({ setThing: () => {}, setPageView: () => {}, counts: undefined, rereadCounts: () => {}, storages: NO_STORAGES });

// useStorages is whether the console has the page storages.
export function useStorages(): StoragesPageState {
  return useContext(Context).storages;
}

// useRereadCounts is how a view tells the layout that what it just did can
// change needs attention's number (a retry): the side navigation reads it
// again at once, not at the next minute.
export function useRereadCounts(): () => void {
  return useContext(Context).rereadCounts;
}

// useThingTitle names the thing a page is about in the window's title, in
// the view's place, while the page is open: “Big Buck Bunny · catalog ·
// zaentrum”.
export function useThingTitle(name: string | null | undefined) {
  const { setThing } = useContext(Context);
  useEffect(() => {
    setThing(name?.trim() || null);
    return () => setThing(null);
  }, [name, setThing]);
}

// usePageView says which view the thing a page is about belongs to, once the
// page knows it: the navigation marks that one.
export function usePageView(view: ListView | null) {
  const { setPageView } = useContext(Context);
  useEffect(() => {
    setPageView(view);
    return () => setPageView(null);
  }, [view, setPageView]);
}

// useOtherCount is how many titles the view other holds, asked as the catalog
// app opens and when the stream says the catalog changed; 0 until it says, and
// from a katalog-manager that can't say.
function useOtherCount(on: boolean): number {
  const gql = useGql();
  const gqlRef = useRef(gql);
  gqlRef.current = gql;
  const [count, setCount] = useState(0);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!on) return;
    let live = true;
    gqlRef
      .current<{ titles: { total: number } }>(OTHER_COUNT_Q)
      .then((d) => live && setCount(d.titles.total))
      .catch(() => {
        // the answer before stands
      });
    return () => {
      live = false;
    };
  }, [on, round]);
  const [again] = useState(() => debounced(() => setRound((n) => n + 1), 1200));
  useCatalogStream(again, on);
  return count;
}

// useAttentionCounts reads the failed steps and the titles that break a rule
// when the app opens and every minute after: needs attention's number in the
// side navigation, and where catalog admin opens.
function useAttentionCounts(on: boolean): { counts: Partial<Counts> | undefined; reread: () => void } {
  const gql = useGql();
  // each count is set as it comes: one that is slow withholds no other
  const [counts, setCounts] = useState<Partial<Counts> | undefined>(undefined);
  const [round, setRound] = useState(0);
  const reread = useCallback(() => setRound((n) => n + 1), []);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const both = () =>
      gql<Parameters<typeof countsOf>[0]>(COUNTS_Q)
        .then(countsOf)
        // one part may fail while the other answers: read each apart then
        .catch(() =>
          Promise.all([
            gql<Parameters<typeof countsOf>[0]>(`query { processingOverview(limit: 1) { failedTotal } }`).catch(() => null),
            gql<Parameters<typeof countsOf>[0]>(`query { libraryCompliance(first: 0) { matching { titles } } }`).catch(() => null),
          ]).then(([a, b]) => countsOf({ ...a, ...b })),
        );
    // asked apart: a katalog-manager older than the matches to check refuses
    // it, and is not asked again in this page load
    const toCheck = () =>
      noMatching.current
        ? Promise.resolve(0)
        : gql<{ matchChecks: { total: number } }>(CHECKS_COUNT).then(
            (d) => d.matchChecks.total,
            (e) => {
              if (!noChecks(failureText(e))) return null;
              noMatching.current = true;
              return 0;
            },
          );
    const set = (part: Partial<Counts>) => live && setCounts((c) => ({ ...c, ...part }));
    const read = () => {
      void both().then(set);
      void toCheck().then((matches) => set({ matches }));
    };
    read();
    const t = setInterval(read, COUNT_EVERY_MS);
    return () => {
      live = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, round]);
  return { counts, reread };
}

// KatalogLayout is an app of the console: the design system's app layout
// with the app's views down the left in the side navigation, its heading
// with the words of its tile, and the current view; it gives the window its
// title.
export function KatalogLayout({ app }: { app: AppKey }) {
  const nav = useNavigate();
  const loc = useLocation();
  const at = viewAt(app, loc.pathname);
  const [pageView, setPageView] = useState<ListView | null>(null);
  // a page about one thing belongs to the thing's view: as the page says, and
  // until it does the view it was opened from
  const shownView = at?.inside && !at.view ? VIEWS.find((v) => v.key === (pageView ?? handOverOf(loc.state)?.view)) : at?.view;
  const others = useOtherCount(app === 'catalog');
  const { counts, reread } = useAttentionCounts(app === 'admin');
  const storages = useStoragesPage(app === 'admin');
  const [thing, setThing] = useState<string | null>(null);
  const setThingStable = useCallback((name: string | null) => setThing(name), []);
  // the outcome that lives above the views: a failure whose view was left
  const above = useOutcome(false, true);
  // it stands on the path the admin is on when it shows, and goes at the next change of path
  const shownAt = useRef<string | null>(null);
  const aboveShown = above.banner !== null;
  const clearAbove = above.clear;
  useEffect(() => {
    const r = aboveFollows(shownAt.current, loc.pathname, aboveShown);
    shownAt.current = r.at;
    if (r.clear) clearAbove();
  }, [aboveShown, loc.pathname, clearAbove]);

  useEffect(() => {
    document.title = windowTitle(app, at?.inside ? thing : at?.view?.name);
  }, [app, at?.view?.name, at?.inside, thing]);

  const full = (v: View) => `${BASE_NOSLASH}${hrefOf(v)}`;
  const n = attentionCount(counts?.failed, counts?.breaking, counts?.matches);
  const groups: SideNavGroup[] = viewsOf(app).map((g) => ({
    name: g.name,
    // storages only while a further volume is mounted and the layout is v2
    views: g.views.filter((v) => (v.key !== 'other' || others > 0 || shownView?.key === 'other') && (v.key !== 'storages' || storages.page === 'on')).map((v) => ({
      href: full(v),
      name: v.name,
      icon: <Icon icon={ICONS[v.icon]} />,
      ...(v.key === 'attention' ? attentionNav(n) : {}),
    })),
  }));

  return (
    <AppLayout
      className="kat__app"
      app={APPS[app].name}
      groups={groups}
      current={shownView ? full(shownView) : undefined}
      inside={at?.inside}
      skipLink={false}
      onNavigate={(e, href) => {
        e.preventDefault();
        nav(stripBase(new URL(href, window.location.origin).pathname));
      }}
    >
      <main className="kat" id={CONTENT_ID} tabIndex={-1}>
        {/* a page about one thing starts with its way back, its own
            heading under it: the app's heading is its views' */}
        {!at?.inside && (
          <div className="kat__head">
            <Heading level={1} chevron>
              {APPS[app].name}
            </Heading>
          </div>
        )}
        <div className="kat__body">
          <Context.Provider value={{ setThing: setThingStable, setPageView, counts, rereadCounts: reread, storages }}>
            <AboveViews.Provider value={above.sink}>
              {/* where a failure shows once the view that sent it was left */}
              {above.banner}
              <Outlet />
            </AboveViews.Provider>
          </Context.Provider>
        </div>
      </main>
    </AppLayout>
  );
}

// OpensOnAttention is catalog admin's own address: it opens needs attention as
// soon as something failed, breaks a rule or has a match to check, or once the
// counts have come and one couldn't be read, and scans where nothing does; the
// page's loading state meanwhile.
export function OpensOnAttention() {
  const { counts } = useContext(Context);
  const to = openingView(counts?.failed, counts?.breaking, counts?.matches);
  if (to) return <Navigate to={`/${to}`} replace />;
  return (
    <div className="kat__state" role="status">
      <Spinner /> <Text variant="muted">Loading what needs attention</Text>
    </div>
  );
}

// NotYet is a view the catalog has no data for yet: the design system's
// empty state with the words of its section. It offers nothing to press,
// for nothing yet does what the section's button would.
export function NotYet({ title }: { title: string }) {
  return <EmptyState illustration="empty" size="lg" headingLevel={2} title={title} />;
}
