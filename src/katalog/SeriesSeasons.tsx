// The seasons of a series' page (section A series' page): each opens and
// closes, and lists its episodes, each row one link to the episode's page.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Badge, Button, Spinner, Status, Text } from '@nalet/design-system';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ListHandOver } from '../lib/apps';
import { useArtwork, useSeen } from '../lib/artwork';
import { useGql } from '../lib/gql';
import { debounced, useCatalogStream } from '../lib/stream';
import { statusShown } from './catalogStatus';
import { fmtCount } from './numbers';
import { keepSeriesPlace, seriesPlaceOf } from './listPlace';
import { EPISODES_Q, openAtFirst, readEpisodes, rowsOf, seasonFacts, seasonsOf, type AbsentEpisode, type Episode, type Season } from './series';
import { fmtDay } from './status';
import { Nothing } from './States';
import { CouldNot, Stale, useAfter } from './ViewStates';
import { MISSING_WORDS as M, SERIES_WORDS as W } from './words';

export function SeriesSeasons({
  seriesId,
  named,
  from,
  total,
  absent,
  unlisted,
  returning,
  atTop,
  onStand,
}: {
  seriesId: string;
  /** the episodes its list has and the library lacks */
  absent: readonly AbsentEpisode[];
  /** the episodes there that its list doesn't have, by id */
  unlisted: readonly string[];
  /** the season the address names */
  named: string | null;
  /** what an episode's page needs to lead on and back */
  from: ListHandOver | null;
  /** how many episodes the series' page says it has, where it says */
  total: number | null;
  /** the page is come back to: what was open and how far it was scrolled */
  returning: boolean;
  /** the page says at its top what was deleted, so it starts there */
  atTop: boolean;
  /** called once, when the seasons first stand on the page */
  onStand?: () => void;
}) {
  const gql = useGql();
  const gqlRef = useRef(gql);
  gqlRef.current = gql;
  const [episodes, setEpisodes] = useState<Episode[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [back] = useState(() => (returning ? seriesPlaceOf(seriesId) : null));
  // what is open: chosen once, then the admin's
  const [open, setOpen] = useState<ReadonlySet<string> | null>(() => (back ? new Set(named === null ? back.open : [...back.open, named]) : null));
  const totalRef = useRef(total);
  totalRef.current = total;
  const live = useRef(true);
  const reading = useRef(0);
  const loadedAt = useRef(Date.now());

  const load = useCallback(async () => {
    const mine = ++reading.current;
    setLoading(true);
    try {
      const all = await readEpisodes(
        async (offset) => (await gqlRef.current<{ episodes: Episode[] }>(EPISODES_Q, { id: seriesId, offset })).episodes,
        totalRef.current,
      );
      if (!live.current || mine !== reading.current) return;
      loadedAt.current = Date.now();
      setEpisodes(all);
      setError(null);
    } catch (e) {
      if (live.current && mine === reading.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (live.current && mine === reading.current) setLoading(false);
    }
  }, [seriesId]);

  useEffect(() => {
    live.current = true;
    void load();
    return () => {
      live.current = false;
    };
  }, [load]);

  const refresh = useMemo(() => debounced(() => void load(), 1200), [load]);
  useCatalogStream(refresh);

  const seasons = useMemo(() => seasonsOf(episodes ?? [], absent), [episodes, absent]);
  const loadingShown = useAfter(loading && !episodes);

  useEffect(() => {
    if (open || !episodes) return;
    const first = openAtFirst(seasons, named);
    setOpen(new Set(first === null ? [] : [first]));
  }, [open, episodes, seasons, named]);

  // Once the seasons stand: a page come back to is where it was, the episode
  // opened from it in focus; else a season the address names is brought into
  // view. A page that says what was deleted stays at its top. What is open and
  // how far it was scrolled are kept for the way back.
  const list = useRef<HTMLDivElement>(null);
  const openNow = useRef(open);
  openNow.current = open;
  const scrolled = useRef(0);
  const opened = useRef<string | null>(back?.opened ?? null);
  const standing = !!episodes && seasons.length > 0 && open !== null;
  useLayoutEffect(() => {
    if (!standing) return;
    const content = list.current?.closest<HTMLElement>('.nc-applayout__content');
    if (!atTop) {
      if (back) {
        if (content) content.scrollTop = back.scroll;
        const link = back.opened ? list.current?.querySelector<HTMLElement>(`a[data-episode="${CSS.escape(back.opened)}"]`) : null;
        link?.focus({ preventScroll: true });
      } else if (named !== null) list.current?.querySelector<HTMLElement>(`[data-season="${CSS.escape(named)}"]`)?.scrollIntoView?.({ block: 'start' });
      else onStand?.();
    }
    scrolled.current = content?.scrollTop ?? 0;
    const note = () => {
      scrolled.current = content!.scrollTop;
    };
    content?.addEventListener('scroll', note, { passive: true });
    return () => {
      content?.removeEventListener('scroll', note);
      keepSeriesPlace(seriesId, { open: [...(openNow.current ?? [])], scroll: scrolled.current, opened: opened.current });
    };
    // once, as the seasons come to stand
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standing]);

  if (!episodes) {
    if (error && !loading) return <CouldNot title={W.couldntLoad} error={error} onRetry={() => void load()} />;
    return (
      <div className="kat__state" role="status">
        {loadingShown && (
          <>
            <Spinner /> <Text variant="muted">{W.loading}</Text>
          </>
        )}
      </div>
    );
  }
  if (!seasons.length) return <Nothing title={W.noEpisodes} />;

  const toggle = (key: string) =>
    setOpen((now) => {
      const next = new Set(now);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <div ref={list}>
      {error && <Stale since={loadedAt.current} error={error} onRetry={() => void load()} />}
      <div className="kat__seasons-tools">
        <Button variant="ghost" size="sm" onClick={() => setOpen(new Set(seasons.map((s) => s.key)))}>
          {W.expandAll}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setOpen(new Set())}>
          {W.collapseAll}
        </Button>
      </div>
      <div className="kat__seasons">
        {seasons.map((s) => (
          <SeasonPart
            key={s.key}
            season={s}
            unlisted={unlisted}
            open={!!open?.has(s.key)}
            onToggle={() => toggle(s.key)}
            from={from}
            onOpen={(id) => {
              opened.current = id;
            }}
          />
        ))}
      </div>
    </div>
  );
}

function SeasonPart({
  season,
  unlisted,
  open,
  onToggle,
  from,
  onOpen,
}: {
  season: Season;
  unlisted: readonly string[];
  open: boolean;
  onToggle: () => void;
  from: ListHandOver | null;
  onOpen: (id: string) => void;
}) {
  const id = `season-${season.key}`;
  const facts = seasonFacts(season);
  return (
    <section className="kat__season" data-season={season.key}>
      <h3 className="kat__season-head">
        <button type="button" className="kat__season-button" aria-expanded={open} aria-controls={id} onClick={onToggle}>
          <span className="kat__season-name">
            {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
            {season.label}
          </span>{' '}
          <span className="kat__season-facts">
            {facts.map(([name, n]) => (
              <span key={name} className="kat__season-fact">
                <span className="kat__muted">{name}</span> <span>{n}</span>{' '}
              </span>
            ))}
          </span>
        </button>
      </h3>
      <div id={id} hidden={!open}>
        {open && (
          <ul className="kat__episodes" aria-label={season.label}>
            {rowsOf(season).map((row) =>
              row.episode ? (
                <EpisodeLine key={row.episode.id} episode={row.episode} unlisted={unlisted.includes(row.episode.id)} from={from} onOpen={onOpen} />
              ) : (
                <AbsentLine key={`absent-${row.absent.episodeNumber}`} episode={row.absent} />
              ),
            )}
          </ul>
        )}
      </div>
    </section>
  );
}

// An episode the library lacks, or one not aired: its number, an empty frame,
// the title and the day the list names, and which it is. No link: there is
// nothing to open, and no picture to ask for.
function AbsentLine({ episode }: { episode: AbsentEpisode }) {
  return (
    <li>
      <div className="kat__episode kat__episode--absent">
        <span className="kat__episode-number">{episode.episodeNumber}</span>{' '}
        <span className="kat__episode-picture kat__episode-picture--absent" />
        <span className="kat__episode-title">{episode.title || '—'}</span>{' '}
        <span className="kat__episode-length">{episode.airDate ? fmtDay(episode.airDate) : ''}</span>{' '}
        <span className="kat__episode-status">
          {episode.aired ? <Status state="warning" text={M.missing} /> : <Status state="neutral" text={M.notAired} />}
        </span>
      </div>
    </li>
  );
}

function EpisodeLine({ episode, unlisted, from, onOpen }: { episode: Episode; unlisted: boolean; from: ListHandOver | null; onOpen: (id: string) => void }) {
  const status = statusShown(episode.catalogStatus, 'episode');
  const frame = useRef<HTMLSpanElement>(null);
  // the episode's frame or still; without one katalog-manager answers the
  // series' backdrop
  const src = useArtwork(useSeen(frame) ? episode.backdropUrl : null);
  return (
    <li>
      <Link className="kat__episode" to={`/item/${episode.id}`} state={from} data-episode={episode.id} onClick={() => onOpen(episode.id)}>
        <span className="kat__episode-number">{episode.episodeNumber ?? '—'}</span>{' '}
        <span ref={frame} className="kat__episode-picture">
          {src && <img src={src} alt="" onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')} />}
        </span>
        <span className="kat__episode-title">
          {episode.title}
          {unlisted && (
            <>
              {' '}
              <Badge tone="amber">{M.notListed}</Badge>
            </>
          )}
        </span>{' '}
        <span className="kat__episode-length">{episode.runtimeMin != null ? W.minutes(fmtCount(Math.round(episode.runtimeMin))) : ''}</span>{' '}
        <span className="kat__episode-status">
          <Status state={status.state} text={status.text} />
        </span>
      </Link>
    </li>
  );
}
