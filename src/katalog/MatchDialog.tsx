import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Banner, Button, Facts, Field, Input, KeepCase, Modal } from '@nalet/design-system';
import { Check, Search, Trash2, TriangleAlert } from 'lucide-react';
import { useArtwork } from '../lib/artwork';
import { BASE_NOSLASH } from '../lib/basepath';
import { codeOf } from '../lib/errors';
import { useGql } from '../lib/gql';
import { read } from '../lib/read';
import { sendsOnEnter } from './keys';
import {
  CANDIDATES_QUERY,
  IDENTIFY,
  fileMinutes,
  firstChoice,
  frameUrl,
  isYear,
  lengthFits,
  matchId,
  matchQuery,
  askCounted,
  matchPosterUrl,
  viewersCounted,
  refusalOf,
  searchOf,
  titled,
  type Candidate,
  type MatchItem,
  type Refusal,
} from './match';
import { fmtCount } from './numbers';
import { SEND_LIMIT_MS, causeFacts, failureText, limited } from './outcome';
import { episodeLabel } from './people';
import { adminViewHref, catalogItemHref } from './processing';
import { CouldntLoad, Loading, Nothing } from './States';
import { fmtDay } from './status';
import { FAILURE_FACTS, FIELD_ACTIONS, MATCH_WORDS as W, TITLE_GONE, TOASTS, type Answer } from './words';
import { ANSWER, IDENTIFY_FILE, firstWrong, wrongChoices, type Wrong } from './wrong';

// The dialog match by hand: what a person decides by, the file beside the
// match; what is wrong of it (K.C51); one search by title or id and year; and
// the matches to choose from. An episode has its file, and its series' dialog
// for the match.
//
// What it does with the title is sent with what it saw of it (seen), read in
// one answer with all the dialog shows and never read again behind it: a title
// that changed meanwhile is refused, and reload reads it all anew.

// a match leaves the title time to be read again where it ends as failed, both
// within the limit of the dialog's send
const IDENTIFY_LIMIT_MS = SEND_LIMIT_MS - 8_000;
const REREAD_LIMIT_MS = 6_000;

type Shown = { state: 'loading' } | { state: 'ready'; item: MatchItem } | { state: 'gone' } | { state: 'failed'; error: string };
type Found = { state: 'loading' } | { state: 'ready'; rows: Candidate[] } | { state: 'failed'; refusal: Refusal | null; error: string };
type Said = Refusal & { facts: { name: string; value: string }[] };

const QUIET: Answer = { done: false, text: '', quiet: true };

export interface MatchDialogProps {
  id: string;
  busy: boolean;
  banner: ReactNode;
  // takes the banner of an earlier send away
  clear: () => void;
  // the view's gate of this dialog's sends (useDialog.send)
  send: (asked: string, run: () => Promise<Answer>, close: () => void) => Promise<boolean>;
  onClose: () => void;
  // the title was matched or an answer kept: the dialog is closed, the view
  // reads again
  onDone: () => void;
  // the title may have changed while the dialog stays
  onChanged: () => void;
  // the dialog of an episode's series takes this one's place
  onSeries: (seriesId: string) => void;
  // the dialog delete takes this one's place, with what this one saw
  onRemoveFile: (title: { type: string; title: string; seen: string }) => void;
}

export function MatchDialog({ id, busy, banner, clear, send, onClose, onDone, onChanged, onSeries, onRemoveFile }: MatchDialogProps) {
  const gql = useGql();
  // a renewed token is used by the next request, and starts none
  const ask = useRef(gql);
  ask.current = gql;
  const [round, setRound] = useState(0);
  const [shown, setShown] = useState<Shown>({ state: 'loading' });
  const [title, setTitle] = useState('');
  const [year, setYear] = useState('');
  const [badYear, setBadYear] = useState(false);
  const [found, setFound] = useState<Found>({ state: 'loading' });
  const [picked, setPicked] = useState<number | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  // what is wrong with the match, as chosen; null: nothing chosen yet
  const [wrong, setWrong] = useState<Wrong | null>(null);
  // counts the matches written while the dialog stayed: a title's pictures
  // keep their address when the match changes
  const [matched, setMatched] = useState(0);
  // only the newest search's answer is taken
  const searches = useRef(0);
  const there = useRef(true);
  const saidBox = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);

  async function fetchItem(limit = SEND_LIMIT_MS): Promise<MatchItem | null> {
    const d = await askCounted(viewersCounted, (viewers) => limited(() => ask.current<{ item: MatchItem | null }>(matchQuery(viewers), { id }), limit));
    return d.item;
  }

  async function search(typed: string, typedYear: string, current: number | null) {
    const mine = ++searches.current;
    setFound({ state: 'loading' });
    setPicked(null);
    try {
      const d = await limited(() => ask.current<{ matchCandidates: Candidate[] }>(CANDIDATES_QUERY, { id, ...searchOf(typed, typedYear) }));
      if (mine !== searches.current) return;
      setFound({ state: 'ready', rows: d.matchCandidates });
      setPicked(firstChoice(d.matchCandidates, current));
    } catch (e) {
      if (mine !== searches.current) return;
      setFound({ state: 'failed', refusal: refusalOf(e), error: failureText(e) });
    }
  }

  useEffect(() => {
    there.current = true;
    return () => {
      there.current = false;
    };
  }, []);

  useEffect(
    () =>
      read(() => fetchItem(), {
        start: () => setShown({ state: 'loading' }),
        data: (item) => {
          if (!item) return setShown({ state: 'gone' });
          // an episode with nothing of its own to answer is matched through
          // its series
          if (item.type === 'episode' && item.series && !wrongChoices(item).length) return onSeries(item.series.id);
          setShown({ state: 'ready', item });
          setWrong(firstWrong(item));
          // an episode is found by its number: it has no matches of its own
          if (item.type !== 'episode') void search('', '', matchId(item));
        },
        error: (error) => setShown({ state: 'failed', error }),
        done: () => {},
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, round],
  );

  useEffect(() => {
    if (said) saidBox.current?.focus();
  }, [said]);

  // a send turns off what had the focus: it stays in the dialog, never on the
  // page behind it
  useEffect(() => {
    if (!busy) return;
    const box = body.current?.closest<HTMLElement>('[role="dialog"]');
    const at = document.activeElement;
    if (box && (!box.contains(at) || at?.matches(':disabled'))) box.focus();
  });

  const item = shown.state === 'ready' ? shown.item : null;
  const current = item ? matchId(item) : null;
  const choices = item ? wrongChoices(item) : [];
  const episode = item?.type === 'episode';
  // another film is in the file than the one matched: that one is no match
  const listed: Found = wrong === 'file' && found.state === 'ready' ? { state: 'ready', rows: found.rows.filter((c) => c.tmdbId !== current) } : found;
  const chosen = listed.state === 'ready' ? (listed.rows.find((c) => c.tmdbId === picked) ?? null) : null;
  const searching = !!item && !episode && (!choices.length || wrong === 'match' || wrong === 'file');
  const answering = wrong === 'part' || wrong === 'nothing' || (episode && wrong === null);
  // what was seen of the title is not what it is: reload first
  const stale = said?.action === 'reload';
  const missing = !item
    ? ''
    : episode
      ? `${item.series?.title ?? ''} ${episodeLabel(item.seasonNumber, item.episodeNumber)}`.trim()
      : titled(item.title, item.year);
  const answered = item?.matchCheck?.answer ?? null;

  // all of it anew: the title as it is now, and the search
  function reload() {
    // the button pressed goes with its banner
    body.current?.closest<HTMLElement>('[role="dialog"]')?.focus();
    clear();
    setSaid(null);
    setTitle('');
    setYear('');
    setBadYear(false);
    setWrong(null);
    searches.current += 1;
    setRound((n) => n + 1);
  }

  function find() {
    if (!isYear(year)) return setBadYear(true);
    setBadYear(false);
    void search(title, year, current);
  }

  async function identify(seenItem: MatchItem, choice: Candidate, fileWrong: boolean): Promise<Answer> {
    const done: Answer = { done: true, text: `${TOASTS.matched} ${titled(choice.title, choice.year)}` };
    let message: string;
    try {
      const d = await limited(
        () =>
          ask.current<{ identify: { status: string; message: string | null } }>(fileWrong ? IDENTIFY_FILE : IDENTIFY, {
            id,
            tmdbId: choice.tmdbId,
            seen: seenItem.matchCheck?.seen ?? null,
          }),
        IDENTIFY_LIMIT_MS,
      );
      if (d.identify.status.toLowerCase() === 'done') return done;
      message = [d.identify.status, d.identify.message].filter(Boolean).join(': ');
    } catch (e) {
      if (!there.current) throw e;
      const refusal = refusalOf(e);
      if (refusal) {
        setSaid({ ...refusal, facts: [{ name: FAILURE_FACTS.details, value: failureText(e) }] });
        return QUIET;
      }
      // another refusal changed nothing
      if (codeOf(e)) throw e;
      message = failureText(e);
    }
    // A match that ends as failed may be written already: the title is read
    // again and shown as it is now.
    const now = await fetchItem(REREAD_LIMIT_MS).catch(() => null);
    onChanged();
    const written = !!now && matchId(now) === choice.tmdbId;
    if (!there.current) return written ? done : { done: false, text: '', details: message };
    if (now) setShown({ state: 'ready', item: now });
    // another match than before: its pictures are loaded anew, and what was
    // chosen for the old one stands no more
    if (now && matchId(now) !== matchId(seenItem)) {
      setMatched((n) => n + 1);
      setPicked(null);
      setWrong(firstWrong(now));
    }
    setSaid({
      text: written ? TOASTS.matched : W.notMatched,
      action: null,
      state: written ? 'warning' : 'error',
      facts: causeFacts(message),
    });
    return QUIET;
  }

  async function match() {
    if (!item || !chosen) return;
    const fileWrong = wrong === 'file';
    setSaid(null);
    await send(
      W.notMatched,
      () => identify(item, chosen, fileWrong),
      () => {
        onClose();
        onDone();
      },
    );
  }

  // keeps the answer: the send's own limit holds, so that one kept late still
  // closes the dialog and has the view read again
  async function answer(seen: string, given: 'PART' | 'RIGHT'): Promise<Answer> {
    try {
      await ask.current(ANSWER, { id, seen, answer: given });
    } catch (e) {
      const refusal = refusalOf(e);
      if (!there.current || !refusal) throw e;
      setSaid({ ...refusal, facts: [{ name: FAILURE_FACTS.details, value: failureText(e) }] });
      return QUIET;
    }
    return { done: true, text: given === 'PART' ? W.fileAPart : W.matchRight };
  }

  async function save() {
    const seen = item?.matchCheck?.seen;
    if (!seen || !answering || !wrong) return;
    setSaid(null);
    await send(
      W.notSaved,
      () => answer(seen, wrong === 'part' ? 'PART' : 'RIGHT'),
      () => {
        onClose();
        onDone();
      },
    );
  }

  const enter = (e: KeyboardEvent<HTMLElement>) => {
    if (!sendsOnEnter(e.nativeEvent, busy)) return;
    e.preventDefault();
    find();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={W.matchByHand}
      width={640}
      sheet
      className="kat__match-modal"
      footer={
        <>
          {wrong === 'file' && item?.matchCheck && (
            <Button
              variant="danger"
              size="sm"
              className="kat__remove-file"
              leading={<Trash2 size={14} />}
              disabled={busy || stale}
              onClick={() => onRemoveFile({ type: item.type, title: item.title, seen: item.matchCheck!.seen })}
            >
              {W.removeFile}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onClose}>
            {W.cancel}
          </Button>
          {/* an episode's wrong file is removed, never matched: it has remove file alone */}
          {!(wrong === 'file' && episode) && (
            <Button
              key={answering ? 'save' : 'match'}
              variant="primary"
              size="sm"
              leading={<Check size={14} />}
              loading={busy}
              disabled={stale || (answering ? !wrong : !chosen)}
              onClick={() => void (answering ? save() : match())}
            >
              {answering ? W.save : W.match}
            </Button>
          )}
        </>
      }
    >
      <div className="kat__form kat__match" ref={body}>
        {said && (
          <div ref={saidBox} tabIndex={-1} className="kat__banner-holder">
            <Banner
              state={said.state}
              details={<Facts items={said.facts} aria-label={`${said.text}, details`} />}
              actions={
                said.action === 'reload' ? (
                  <Button variant="ghost" size="sm" onClick={reload}>
                    {W.reload}
                  </Button>
                ) : said.action === 'settings' ? (
                  <SettingsLink />
                ) : said.action === 'retry' ? (
                  <Button variant="ghost" size="sm" disabled={busy || !chosen} onClick={() => void match()}>
                    {W.tryAgain}
                  </Button>
                ) : undefined
              }
            >
              {said.text}
            </Banner>
          </div>
        )}
        {banner}
        {shown.state === 'loading' && <Loading what="Loading the title" />}
        {shown.state === 'failed' && <CouldntLoad what="the title" error={shown.error} onRetry={reload} size="sm" headingLevel={3} />}
        {shown.state === 'gone' && <Nothing title={TITLE_GONE} />}
        {item && (episode ? <Episode item={item} /> : <Compared item={item} round={matched} />)}
        {item && choices.length > 0 && (
          <div className="kat__wrong" role="group" aria-label={W.wrong}>
            <span className="kat__wrong-name" aria-hidden="true">
              {W.wrong}
            </span>
            {choices.map((c) => (
              <Button
                key={c}
                variant={wrong === c ? 'default' : 'ghost'}
                size="sm"
                className="kat__wrong-choice"
                // series leads to another dialog: it is not one that stays chosen
                aria-pressed={c === 'series' ? undefined : wrong === c}
                disabled={busy}
                onClick={() => {
                  if (c === 'series') return onSeries(item.series!.id);
                  // what was said of a send goes with its choice; match changed stays until reload
                  setSaid((s) => (s?.action === 'reload' ? s : null));
                  setWrong(c);
                }}
              >
                {W.choices[c]}
              </Button>
            ))}
          </div>
        )}
        {answered && <Facts items={[{ name: W.answered, value: fmtDay(answered.at) }]} aria-label={W.answered} />}
        {(wrong === 'file' || wrong === 'part') && <Facts items={[{ name: W.missingAgain, value: <KeepCase>{missing}</KeepCase> }]} aria-label={W.missingAgain} />}
        {searching && (
          <>
            <div className="kat__find">
              <Field label={W.titleOrId}>
                <Input value={title} disabled={busy} autoComplete="off" onChange={(e) => setTitle(e.target.value)} onKeyDown={enter} />
              </Field>
              <Field label={W.year} error={badYear ? FIELD_ACTIONS.notANumber : undefined}>
                <Input
                  value={year}
                  disabled={busy}
                  autoComplete="off"
                  inputMode="numeric"
                  onChange={(e) => {
                    setYear(e.target.value);
                    setBadYear(false);
                  }}
                  onKeyDown={enter}
                />
              </Field>
              <Button size="sm" leading={<Search size={14} />} aria-label={W.search} disabled={busy} className="kat__find-go" onClick={find}>
                <span className="kat__find-word">{W.search}</span>
              </Button>
            </div>
            <Matches found={listed} current={current} minutes={fileMinutes(item!)} picked={picked} busy={busy} onPick={setPicked} onRetry={find} />
          </>
        )}
      </div>
    </Modal>
  );
}

function SettingsLink() {
  return (
    <a className="nc-link" href={adminViewHref(BASE_NOSLASH, 'settings')}>
      {W.openSettings}
    </a>
  );
}

// A value that speaks against the match: the warning colour and its icon.
function Off({ children, said }: { children: ReactNode; said?: boolean }) {
  return (
    <span className="kat__off">
      {children} <TriangleAlert size={14} {...(said ? { role: 'img', 'aria-label': W.differs } : { 'aria-hidden': true })} />
    </span>
  );
}

// A picture's place, held while it loads; a dash where there is none. round: a
// change of it loads the picture again from the same address.
function Picture({ url, className, round = 0 }: { url: string | null; className: string; round?: number }) {
  const src = useArtwork(url, round);
  if (!url) return <>—</>;
  return <span className={className}>{src && <img src={src} alt="" />}</span>;
}

// An episode's file beside its number and title.
function Episode({ item }: { item: MatchItem }) {
  const minutes = fileMinutes(item);
  const viewers = item.matchCheck?.viewers;
  return (
    <div className="kat__match-episode">
      <Picture url={frameUrl(item)} className="kat__still" />
      <div className="kat__match-episode-about">
        <span className="kat__break">
          <KeepCase>{`${episodeLabel(item.seasonNumber, item.episodeNumber)} ${item.title}`}</KeepCase>
        </span>
        <Facts
          items={[
            { name: W.length, value: minutes == null ? '—' : W.minutes(minutes) },
            ...(viewers ? [{ name: W.viewers, value: fmtCount(viewers) }] : []),
          ]}
          aria-label={W.file}
        />
      </div>
    </div>
  );
}

// The file beside the match, a row a fact. A title without a match has the
// file alone, and of it only what needs no match.
function Compared({ item, round }: { item: MatchItem; round: number }) {
  const matched = item.match === 'MATCHED';
  const series = item.type === 'series';
  const check = item.matchCheck;
  const speaks = (kind: string) => matched && !!check?.signs.some((s) => s.kind === kind);
  const minutes = fileMinutes(item);
  const searched = check?.searchedYear ?? null;
  const rows: { name: string; file: ReactNode; match: ReactNode }[] = [
    {
      name: W.picture,
      file: <Picture url={frameUrl(item)} className="kat__still" round={round} />,
      match: <Picture url={matched ? matchPosterUrl(item) : null} className="kat__post" round={round} />,
    },
  ];
  if (matched) {
    // the title's year may be one set by hand: where the years differ, the
    // sign says which the match's is
    const year = check?.signs.find((s) => s.kind === 'YEAR')?.match ?? item.year;
    rows.push(
      { name: W.name, file: check?.nameDiffers ? <Off>{W.differs}</Off> : '—', match: item.title },
      { name: W.year, file: speaks('YEAR') ? <Off said>{searched}</Off> : (searched ?? '—'), match: year ?? '—' },
    );
  }
  if (series) {
    rows.push({ name: W.episodes, file: item.episodeCount == null ? '—' : fmtCount(item.episodeCount), match: null });
  } else {
    const said = minutes == null ? '—' : W.minutes(minutes);
    const meant = check?.matchMinutes;
    rows.push({ name: W.length, file: speaks('LENGTH') ? <Off said>{said}</Off> : said, match: meant == null ? '—' : W.minutes(meant) });
  }
  // how many reported it, where the catalog counts them and one did
  if (check?.viewers) rows.push({ name: W.viewers, file: fmtCount(check.viewers), match: null });
  return (
    <table className="kat__beside">
      <thead>
        <tr>
          <td />
          <th scope="col">{W.file}</th>
          {matched && <th scope="col">{series ? W.series : W.movie}</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name}>
            <th scope="row">{r.name}</th>
            <td>{r.file}</td>
            {matched && <td>{r.match}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// The matches, or what stands in their place: the search under way, why there
// are none, or that there are none.
function Matches({
  found,
  current,
  minutes,
  picked,
  busy,
  onPick,
  onRetry,
}: {
  found: Found;
  current: number | null;
  minutes: number | null;
  picked: number | null;
  busy: boolean;
  onPick: (tmdbId: number) => void;
  onRetry: () => void;
}) {
  const ids = useId();
  if (found.state === 'loading') {
    return (
      <div className="kat__cands-held">
        <Loading what="Loading the titles" />
      </div>
    );
  }
  if (found.state === 'failed') {
    if (found.refusal?.action === 'settings') {
      return (
        <Banner state="warning" actions={<SettingsLink />}>
          {W.keyNotSet}
        </Banner>
      );
    }
    return (
      <Banner
        state="error"
        details={<Facts items={causeFacts(found.error)} aria-label={`${W.notLoaded}, details`} />}
        actions={
          <Button variant="ghost" size="sm" disabled={busy} onClick={onRetry}>
            {W.tryAgain}
          </Button>
        }
      >
        {W.notLoaded}
      </Banner>
    );
  }
  if (!found.rows.length) return <Facts items={[{ name: W.matches, value: '0' }]} aria-label={W.matches} />;
  return (
    <ul className="kat__cands" aria-label={W.matches}>
      {found.rows.map((c) => {
        const about = `${ids}-${c.tmdbId}`;
        return (
          // a press anywhere on the row chooses it, but on its own link; the
          // keyboard chooses with the row's button
          <li
            key={c.tmdbId}
            className={c.tmdbId === picked ? 'kat__cand kat__cand--on' : 'kat__cand'}
            onClick={(e) => {
              if (!busy && !(e.target as Element).closest('a')) onPick(c.tmdbId);
            }}
          >
            <span className="kat__cand-pic">{c.posterUrl && <img src={c.posterUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />}</span>
            <span className="kat__cand-text">
              <Button variant="ghost" size="sm" className="kat__cand-pick" aria-pressed={c.tmdbId === picked} aria-describedby={about} disabled={busy}>
                <KeepCase>{titled(c.title, c.year)}</KeepCase>
              </Button>
              {c.originalTitle && c.originalTitle !== c.title && <span className="kat__cand-sub">{c.originalTitle}</span>}
              <span className="kat__cand-sub">{W.id(c.tmdbId)}</span>
            </span>
            <span className="kat__cand-end" id={about}>
              {c.minutes != null && <span className={lengthFits(c.minutes, minutes) ? 'kat__fits' : undefined}>{W.minutes(c.minutes)}</span>}
              {c.tmdbId === current && <span className="kat__muted">{W.matched}</span>}
              {c.inLibrary.length > 0 && (
                <a className="nc-link" href={catalogItemHref(BASE_NOSLASH, c.inLibrary[0].id)} target="_blank" rel="noreferrer">
                  {W.inLibrary}
                </a>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
