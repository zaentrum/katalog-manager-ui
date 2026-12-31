import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  APPS,
  REDIRECTS,
  VIEWS,
  afterSignIn,
  appKeyOf,
  attentionCount,
  attentionNav,
  backToList,
  filtered,
  handOverOf,
  hrefOf,
  openingView,
  returnTo,
  rootRedirect,
  tabOf,
  tabParamsOf,
  titlesFilterOf,
  titlesParamsOf,
  viewAt,
  viewOfTitle,
  viewsOf,
  windowTitle,
} from './apps.ts';

test('the two apps by the words of their tiles, each by its mount', () => {
  assert.deepEqual(APPS.catalog, { key: 'catalog', name: 'catalog' });
  assert.deepEqual(APPS.admin, { key: 'admin', name: 'catalog admin' });
  assert.equal(appKeyOf('/katalog/'), 'catalog');
  assert.equal(appKeyOf('/katalog-manage/'), 'admin');
  // H.C8: the narrowest tile holds 15 characters of a name
  assert.ok(APPS.admin.name.length <= 15);
});

test('each view: its app, group, name, icon, address and window title, in the table’s order', () => {
  const table = VIEWS.map((v) => [v.app, v.group, v.name, v.icon, hrefOf(v), windowTitle(v.app, v.name)].join(' | '));
  assert.deepEqual(table, [
    'catalog | work | movies | film | /movies | movies · catalog · zaentrum',
    'catalog | work | series | tv | /series | series · catalog · zaentrum',
    'catalog | work | missing | circle-dashed | /missing | missing · catalog · zaentrum',
    'catalog | work | collections | layers | /collections | collections · catalog · zaentrum',
    'catalog | work | other | shapes | /other | other · catalog · zaentrum',
    'admin | work | needs attention | triangle-alert | /attention | needs attention · catalog admin · zaentrum',
    'admin | work | scans | folder-search | /scans | scans · catalog admin · zaentrum',
    'admin | work | activity | activity | /activity | activity · catalog admin · zaentrum',
    'admin | work | processing | workflow | /processing | processing · catalog admin · zaentrum',
    'admin | work | rules | list-checks | /rules | rules · catalog admin · zaentrum',
    'admin | work | leftovers | folder-x | /leftovers | leftovers · catalog admin · zaentrum',
    'admin | setup | libraries | folders | /libraries | libraries · catalog admin · zaentrum',
    'admin | setup | storages | hard-drive | /storages | storages · catalog admin · zaentrum',
    'admin | setup | settings | settings | /settings | settings · catalog admin · zaentrum',
  ]);
  assert.deepEqual(
    viewsOf('admin').map((g) => `${g.name}: ${g.views.map((v) => v.name).join(', ')}`),
    ['work: needs attention, scans, activity, processing, rules, leftovers', 'setup: libraries, storages, settings'],
  );
  assert.deepEqual(viewsOf('catalog').map((g) => `${g.name}: ${g.views.map((v) => v.name).join(', ')}`), ['work: movies, series, missing, collections, other']);
  // a page about one thing names it in the view's place
  assert.equal(windowTitle('catalog', 'Big Buck Bunny'), 'Big Buck Bunny · catalog · zaentrum');
  assert.equal(windowTitle('admin'), 'catalog admin · zaentrum');
});

test('K.C34: an address belongs to its view; a title’s and a person’s page is inside one the page names', () => {
  const at = (app: 'catalog' | 'admin', path: string) => {
    const v = viewAt(app, path);
    return v ? `${v.view?.key ?? '-'}${v.inside ? ' inside' : ''}` : 'none';
  };
  assert.equal(at('catalog', '/movies'), 'movies');
  assert.equal(at('catalog', '/series'), 'series');
  assert.equal(at('catalog', '/other'), 'other');
  assert.equal(at('catalog', '/collections'), 'collections');
  assert.equal(at('catalog', '/item/abc'), '- inside');
  assert.equal(at('catalog', '/person/7'), '- inside');
  assert.equal(at('admin', '/attention'), 'attention');
  assert.equal(at('admin', '/scans'), 'scans');
  assert.equal(at('admin', '/rules'), 'rules');
  assert.equal(at('admin', '/settings'), 'settings');
  // the apps' own addresses lead on
  assert.equal(at('catalog', '/'), 'none');
  assert.equal(at('admin', '/'), 'none');
  // another app's view is none of this one's
  assert.equal(at('catalog', '/rules'), 'none');
  assert.equal(at('admin', '/collections'), 'none');
});

test('K.C34: the current view on a title’s page is the title’s', () => {
  assert.equal(viewOfTitle('movie', false), 'movies');
  assert.equal(viewOfTitle('series', false), 'series');
  assert.equal(viewOfTitle('season', false), 'series');
  assert.equal(viewOfTitle('episode', true), 'series');
  assert.equal(viewOfTitle('episode', false), 'other');
  for (const type of ['album', 'track', 'anything']) assert.equal(viewOfTitle(type, false), 'other', type);
});

test('K.C34: the old address leads to movies with its query, and with type=series to series', () => {
  assert.equal(rootRedirect(''), '/movies');
  assert.equal(rootRedirect('?q=bunny&sort=year'), '/movies?q=bunny&sort=year');
  assert.equal(rootRedirect('?type=movie&genre=Drama'), '/movies?type=movie&genre=Drama');
  assert.equal(rootRedirect('?type=series'), '/series');
  assert.equal(rootRedirect('?q=a&type=series&year=2019'), '/series?q=a&year=2019');
});

test('scan leads to scans', () => {
  assert.deepEqual(REDIRECTS, { scan: 'scans' });
  assert.ok(VIEWS.some((v) => v.path === REDIRECTS.scan));
});

test('catalog admin opens on needs attention where something failed, breaks a rule or has a match to check, or a count couldn’t be read; on scans where nothing does', () => {
  assert.equal(openingView(undefined, 0, 0), undefined);
  assert.equal(openingView(0, undefined, 0), undefined);
  assert.equal(openingView(0, 0, undefined), undefined);
  assert.equal(openingView(null, undefined, 0), undefined);
  // what one count says is not held back by another that is on its way
  assert.equal(openingView(undefined, 3, undefined), 'attention');
  assert.equal(openingView(2, 0, 0), 'attention');
  assert.equal(openingView(0, 5, 0), 'attention');
  assert.equal(openingView(0, 0, 1), 'attention');
  assert.equal(openingView(0, 0, 0), 'scans');
  assert.equal(openingView(null, 0, 0), 'attention');
  assert.equal(openingView(0, null, 0), 'attention');
  assert.equal(openingView(0, 0, null), 'attention');
  assert.equal(attentionCount(2, 10, 3), 15);
  assert.equal(attentionCount(2, 10), 12);
  assert.equal(attentionCount(0, 0), undefined);
  assert.equal(attentionCount(null, 4), 4);
});

test('the count in the side navigation: the number, the warning colour, and what a screen reader hears', () => {
  assert.deepEqual(attentionNav(12), { count: 12, attention: true, label: 'needs attention, 12' });
  assert.equal(attentionNav(1).label, 'needs attention, 1');
  // the label's count is written as the language writes it
  assert.equal(attentionNav(1200).label, 'needs attention, 1,200');
  // none where there are none
  assert.deepEqual(attentionNav(undefined), {});
  assert.deepEqual(attentionNav(attentionCount(0, 0)), {});
});

test('signing in keeps the address: it goes as the sign-in’s state and comes back, this app’s alone', () => {
  const at = (pathname: string, search = '', hash = '') => ({ pathname, search, hash });
  assert.equal(returnTo('/katalog-manage/', at('/katalog-manage/rules', '?x=1', '#a')), '/katalog-manage/rules?x=1#a');
  assert.equal(returnTo('/katalog/', at('/katalog/item/abc', '?tab=files')), '/katalog/item/abc?tab=files');
  assert.equal(returnTo('/katalog/', at('/katalog/auth/callback', '?code=1')), undefined);
  assert.equal(afterSignIn('/katalog/', '/katalog/item/abc?tab=files'), '/katalog/item/abc?tab=files');
  assert.equal(afterSignIn('/katalog-manage/', '/katalog-manage/rules'), '/katalog-manage/rules');
  // none, or one that isn't this app's address: the app's own
  for (const state of [undefined, null, 42, '', 'rules', '//elsewhere.example/x', 'https://elsewhere.example/', '/katalog-manage/rules', '/katalogue/x', '/katalog/auth/callback?code=1']) {
    assert.equal(afterSignIn('/katalog/', state), '/katalog/', String(state));
  }
  // at the root of a site of its own
  assert.equal(afterSignIn('/', '/rules?x=1'), '/rules?x=1');
  assert.equal(afterSignIn('/', 'x'), '/');
  assert.equal(afterSignIn('/', '//elsewhere.example/x'), '/');
});

test('K.C34: each view’s filters are in the address, by the section’s names, and one it doesn’t have is left aside', () => {
  const query = 'q=bunny&type=album&genre=Drama&year=2008&match=matched&original=no';
  const read = (view: 'movies' | 'series' | 'other') => titlesParamsOf(titlesFilterOf(new URLSearchParams(query), view)).toString();
  assert.equal(read('movies'), 'q=bunny&genre=Drama&year=2008&match=matched&original=no');
  assert.equal(read('series'), 'q=bunny&genre=Drama&year=2008&match=matched');
  assert.equal(read('other'), 'q=bunny&type=album&genre=Drama&year=2008&original=no');
  // all is left out
  assert.equal(read('movies').length > 0, true);
  assert.equal(titlesParamsOf(titlesFilterOf(new URLSearchParams(), 'movies')).toString(), '');
  // a value that isn't one is all
  assert.deepEqual(titlesFilterOf(new URLSearchParams('original=maybe&year=soon'), 'movies'), { search: '', type: '', genre: '', year: '', library: '', match: '', gaps: '', hasOriginal: '', file: '' });
});

test('a title’s tab is in the address, by the section’s names; the first is left out', () => {
  const tabs = ['overview', 'steps', 'assets', 'media', 'chapters', 'trailers', 'cast', 'diagnostics'];
  assert.equal(tabOf(new URLSearchParams('tab=files'), tabs), 'assets');
  assert.equal(tabOf(new URLSearchParams('tab=segments'), tabs), 'media');
  assert.equal(tabOf(new URLSearchParams('tab=cast'), tabs), 'cast');
  assert.equal(tabOf(new URLSearchParams(), tabs), 'overview');
  // a tab this title hasn't, or no tab's name: the first
  assert.equal(tabOf(new URLSearchParams('tab=episodes'), tabs), 'overview');
  assert.equal(tabOf(new URLSearchParams('tab=assets'), tabs), 'overview');
  assert.equal(tabParamsOf('assets').toString(), 'tab=files');
  assert.equal(tabParamsOf('media').toString(), 'tab=segments');
  assert.equal(tabParamsOf('overview').toString(), '');
});

test('K.C34: a title’s page leads back to its view, as the list was filtered where it was opened from that view', () => {
  const from = { view: 'movies', list: '?q=bunny&genre=Drama' };
  assert.equal(backToList(from, 'movies'), '/movies?q=bunny&genre=Drama');
  assert.equal(backToList(from, 'series'), '/series');
  assert.equal(backToList({ view: 'movies', list: '' }, 'movies'), '/movies');
  assert.equal(backToList({ view: 'movies', list: '?' }, 'movies'), '/movies');
  assert.equal(backToList(null, 'other'), '/other');
  assert.equal(backToList({ from: { id: 'x', title: 'y' } }, 'movies'), '/movies');
  // nothing but a query of a view is followed
  assert.equal(backToList({ view: 'movies', list: '//elsewhere.example' }, 'movies'), '/movies');
  assert.equal(backToList({ view: 'movies', list: '?q=a#x' }, 'movies'), '/movies');
  assert.equal(handOverOf({ view: 'rules', list: '?q=a' }), null);
  assert.deepEqual(handOverOf({ view: 'series', list: '?q=a' }), { view: 'series', list: '?q=a' });
});

test('an empty list with a filter set is no match, without one a view that holds nothing', () => {
  assert.equal(filtered(titlesFilterOf(new URLSearchParams(''), 'movies')), false);
  assert.equal(filtered(titlesFilterOf(new URLSearchParams('type=album'), 'other')), true);
  assert.equal(filtered(titlesFilterOf(new URLSearchParams('q=a'), 'series')), true);
});
