// The seasons of a series' page (section A series' page): each opens and
// closes, and lists its episodes, each row one link to the episode's page.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, Spinner, Status, Text } from '@nalet/design-system';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ListHandOver } from '../lib/apps';
import { useArtwork, useSeen } from '../lib/artwork';
import { useGql } from '../lib/gql';
import { debounced, useCatalogStream } from '../lib/stream';
import { statusShown } from './catalogStatus';
import { fmtCount } from './numbers';
import { EPISODES_Q, EPISODE_PAGE, openAtFirst, seasonsOf, type Episode, type Season } from './series';
import { Nothing } from './States';
import { CouldNot, Stale, useAfter } from './ViewStates';
import { SERIES_WORDS as W } from './words';

export function SeriesSeasons({
  seriesId,
  named,
  from,
  onStand,
}: {
  seriesId: string;
  /** the season the address names */
  named: string | null;
  /** what an episode's page needs to lead on and back */
  from: ListHandOver | null;
  /** called once, when the seasons first stand on the page */
  onStand?: () => void;
}) {
  const gql = useGql();
  const gqlRef = useRef(gql);
  gqlRef.current = gql;
  const [episodes, setEpisodes] = useState<Episode[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // what is open: chosen once, then the admin's
  const [open, setOpen] = useState<ReadonlySet<string> | null>(null);
  const live = useRef(true);
  const reading = useRef(0);
  const loadedAt = useRef(Date.now());

  const load = useCallback(async () => {
    const mine = ++reading.current;
    setLoading(true);
    try {
      const all: Episode[] = [];
      for (let offset = 0; ; offset += EPISODE_PAGE) {
        const d = await gqlRef.current<{ episodes: Episode[] }>(EPISODES_Q, { id: seriesId, offset });
        all.push(...d.episodes);
        if (d.episodes.length < EPISODE_PAGE) break;
      }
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

  const seasons = useMemo(() => seasonsOf(episodes ?? []), [episodes]);
  const loadingShown = useAfter(loading && !episodes);

  useEffect(() => {
    if (open || !episodes) return;
    const first = openAtFirst(seasons, named);
    setOpen(new Set(first === null ? [] : [first]));
  }, [open, episodes, seasons, named]);

  // a season the address names is brought into view, once
  const list = useRef<HTMLDivElement>(null);
  const brought = useRef(false);
  useLayoutEffect(() => {
    if (brought.current || !open) return;
    brought.current = true;
    if (named !== null) list.current?.querySelector<HTMLElement>(`[data-season="${CSS.escape(named)}"]`)?.scrollIntoView?.({ block: 'start' });
    else onStand?.();
  }, [open, named, onStand]);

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
          <SeasonPart key={s.key} season={s} open={!!open?.has(s.key)} onToggle={() => toggle(s.key)} from={from} />
        ))}
      </div>
    </div>
  );
}

function SeasonPart({ season, open, onToggle, from }: { season: Season; open: boolean; onToggle: () => void; from: ListHandOver | null }) {
  const id = `season-${season.key}`;
  const facts = [
    [W.episodes, season.episodes.length],
    [W.ready, season.ready],
    [W.failed, season.failed],
    [W.filesGone, season.gone],
  ] as const;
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
                <span className="kat__muted">{name}</span> <span>{fmtCount(n)}</span>{' '}
              </span>
            ))}
          </span>
        </button>
      </h3>
      <div id={id} hidden={!open}>
        {open && (
          <ul className="kat__episodes" aria-label={season.label}>
            {season.episodes.map((e) => (
              <EpisodeLine key={e.id} episode={e} from={from} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function EpisodeLine({ episode, from }: { episode: Episode; from: ListHandOver | null }) {
  const status = statusShown(episode.catalogStatus, 'episode');
  const frame = useRef<HTMLSpanElement>(null);
  // the episode's frame or still; without one katalog-manager answers the
  // series' backdrop
  const src = useArtwork(useSeen(frame) ? episode.backdropUrl : null);
  return (
    <li>
      <Link className="kat__episode" to={`/item/${episode.id}`} state={from}>
        <span className="kat__episode-number">{episode.episodeNumber ?? '—'}</span>{' '}
        <span ref={frame} className="kat__episode-picture">
          {src && <img src={src} alt="" onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')} />}
        </span>
        <span className="kat__episode-title">{episode.title}</span>{' '}
        <span className="kat__episode-length">{episode.runtimeMin != null ? W.minutes(fmtCount(Math.round(episode.runtimeMin))) : ''}</span>{' '}
        <span className="kat__episode-status">
          <Status state={status.state} text={status.text} />
        </span>
      </Link>
    </li>
  );
}
