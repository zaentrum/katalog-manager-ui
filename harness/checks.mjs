// The harness's matches to check, on the titles of matches.mjs: the list, the
// answers and the removal of a wrong file. All of it made up.
//
// ?mock=onecheck | elevenchecks | manychecks (300) | nochecks sets how many
// the list has; viewers adds who reported a match, the episode among them.
// mock-fail: matchChecks=fail, answerMatch=changed|busy, deleteItem=changed.
import { allTitles, checkOf, dropTitle, madeTitle, seenOf, titleOf } from './matches.mjs';

const refused = (op, code, message) => ({ errors: [{ message, path: [op], extensions: { code } }] });
const changed = (op, id) => refused(op, 'MATCH_CHANGED', `${id} changed since you looked: its match, the answer to it or its file is another one now. Nothing was changed.`);

const MADE = { onecheck: 1, elevenchecks: 11, manychecks: 300, nochecks: 0, empty: 0, never: 0 };

// the titles the list holds: what speaks against a match, or people who
// reported it, and no answer
function toCheck(scenario) {
  const viewers = scenario === 'viewers';
  const speaking = () => allTitles().filter((t) => t.match === 'MATCHED' && !t.answer && (viewers ? t.viewers > 0 || t.signs.length > 0 : t.type !== 'episode' && t.signs.length > 0));
  const n = MADE[scenario];
  if (n === 0) return [];
  if (n !== undefined) {
    // the harness's own first, then made ones up to the number asked for
    for (let i = speaking().length + 1; i <= n; i += 1) madeTitle(i);
    return speaking().slice(0, n);
  }
  return speaking().sort((a, b) => (viewers ? b.viewers - a.viewers : 0) || b.signs.length - a.signs.length);
}

function rowOf(t, scenario) {
  const series = t.series ? titleOf(t.series) : null;
  const { signs, viewers } = checkOf(t, scenario);
  return {
    item: {
      id: t.id, type: t.type, title: t.title, year: t.year,
      posterUrl: `/api/manage/artwork/${t.id}/poster`, backdropUrl: `/api/manage/artwork/${t.id}/backdrop`,
      seasonNumber: t.season ?? null, episodeNumber: t.episode ?? null,
      series: series ? { id: series.id, title: series.title } : null,
    },
    matchCheck: { signs, ...(viewers === undefined ? {} : { viewers }) },
  };
}

function list(vars, scenario, mode) {
  if (mode === 'fail') return { errors: [{ message: 'The database gives no answer.', path: ['matchChecks'] }] };
  const all = toCheck(scenario);
  const from = vars.after ? Number(vars.after) : 0;
  const first = Math.min(200, vars.first ?? 50);
  const rows = all.slice(from, from + first).map((t) => rowOf(t, scenario));
  const to = from + rows.length;
  return { data: { matchChecks: { rows, total: all.length, nextCursor: to < all.length ? String(to) : null } } };
}

function answer(vars, mode, scenario) {
  const t = titleOf(vars.id);
  if (mode === 'busy') return refused('answerMatch', 'CATALOG_BUSY', 'The catalog is busy. Nothing was changed. Try again.');
  if (mode === 'changed' || (t && vars.seen !== seenOf(t))) return changed('answerMatch', vars.id);
  if (!t) return refused('answerMatch', 'NOT_FOUND', `there is no item ${vars.id}`);
  t.answer = { answer: vars.answer, at: '2026-12-30T10:00:00Z' };
  return { data: { answerMatch: checkOf(t, scenario) } };
}

const preview = (t) => ({
  data: {
    removalPreview: { items: 1, seasons: 0, episodes: 0, files: t.hasFile ? 1 : 0, packages: 1, onlyCopies: [], unlinked: [], kept: [], refused: null },
  },
});

function remove(t, vars, mode) {
  if (mode === 'changed' || vars.seen !== seenOf(t)) return changed('deleteItem', t.id);
  dropTitle(t.id);
  return { data: { deleteItem: { deleted: true, itemsRemoved: 1, filesRemoved: vars.f ? 1 : 0, packagesRemoved: vars.p ? 1 : 0, errors: [], onlyCopies: [] } } };
}

/** The answer to a request of the matches to check; null for any other. */
export function checkAnswer(query, vars, scenario, mode) {
  if (/\bmatchChecks\s*\(/.test(query)) return list(vars, scenario, mode);
  if (/\banswerMatch\s*\(/.test(query)) return answer(vars, mode, scenario);
  const t = titleOf(vars.id);
  if (!t) return null;
  if (/\bremovalPreview\s*\(/.test(query)) return preview(t);
  if (/\bdeleteItem\s*\(/.test(query)) return remove(t, vars, mode);
  return null;
}
