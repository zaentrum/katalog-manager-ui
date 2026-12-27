import { useState } from 'react';
import { Badge, Button, DataTable, Divider, EmptyState, Facts, Heading, NumberCell, Tabs } from '@nalet/design-system';
import type { DataTableColumn } from '@nalet/design-system';
import { CREDITS_POPIN } from './tables';
import { ArrowLeft, Lock } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useArtwork } from '../lib/artwork';
import { useQuery } from '../lib/useQuery';
import {
  creditRow,
  externalIdsText,
  fromItem,
  hasEpisodeCounts,
  lockSummary,
  portraitUrl,
  type CreditRow,
  type PersonCredit,
} from './people';
import { fmtTime } from './status';
import { TabLabel } from './TabLabel';
import { usePageView, useThingTitle } from './KatalogLayout';
import { backToList, handOverOf, type ListHandOver } from '../lib/apps';
import { Loading, Nothing, ReadFailed } from './States';
import { EMPTY, NOT_IN_CATALOG, VIEW_WORDS } from './words';

interface Person {
  id: string;
  name: string;
  sortName: string | null;
  alsoKnownAs: string[];
  birthDate: string | null;
  deathDate: string | null;
  birthPlace: string | null;
  biography: { language: string; text: string }[];
  tmdbPersonId: string | null;
  imdbId: string | null;
  knownForDepartment: string | null;
  metadataLocked: boolean;
  lockedFields: string[];
  tmdbFetchedAt: string | null;
  modifiedAt: string | null;
}

// A person's record as katalog-manager keeps it, read-only. Dates are
// YYYY-MM-DD and shown as stored.
const PERSON_Q = `query Person($id: ID!) {
  person(id: $id) {
    id name sortName alsoKnownAs birthDate deathDate birthPlace
    biography { language text }
    tmdbPersonId imdbId knownForDepartment metadataLocked lockedFields
    tmdbFetchedAt modifiedAt
  }
}`;

// Their credits: every title that credits them, newest first, as
// katalog-manager orders them. Asked apart from the record, so the record
// still reads from a katalog-manager older than Person.credits: the console
// is released apart from it.
const CREDITS_Q = `query PersonCredits($id: ID!) {
  person(id: $id) {
    credits {
      id role job character episodeCount
      item { id title year seasonNumber episodeNumber parent { id title } }
    }
  }
}`;

export function PersonDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  // The cast tab passes the title it was opened from; a deep link has none.
  const { state } = useLocation();
  const from = fromItem(state);
  const handOver = handOverOf(state);
  const view = handOver?.view ?? 'movies';
  usePageView(view);
  // back to the title it was opened from, else to the view
  const back = () => (from ? nav(`/item/${from.id}`, { state: handOver }) : nav(backToList(state, view), { state: { restore: true } }));
  // what a title opened from the credits needs to lead back
  const onward = { view, list: handOver?.list ?? '' };
  const { data, loading, error, refetch } = useQuery<{ person: Person | null }>(PERSON_Q, { id }, [id]);
  const credits = useQuery<{ person: { credits: PersonCredit[] } | null }>(CREDITS_Q, { id }, [id]);
  const portrait = useArtwork(id ? portraitUrl(id) : null);
  const [tab, setTab] = useState('overview');

  const person = data?.person;
  useThingTitle(person?.name);
  if (loading && !person) return <Loading what="loading person…" />;
  if (error && !person) return <ReadFailed what="the person" error={error} onRetry={refetch} />;
  if (!person) {
    return (
      <EmptyState
        illustration="unknown"
        size="lg"
        title={NOT_IN_CATALOG}
        actions={
          <Button size="sm" leading={<ArrowLeft size={14} />} onClick={back}>
            back
          </Button>
        }
      />
    );
  }

  const ids = externalIdsText(person);
  const locked = person.metadataLocked || person.lockedFields.length > 0;

  return (
    <div>
      <Button
        variant="ghost"
        size="sm"
        leading={<ArrowLeft size={14} />}
        onClick={back}
      >
        {from ? from.title : VIEW_WORDS[view].heading}
      </Button>

      <div className="kat__obj-head">
        {portrait && (
          <img
            className="kat__obj-poster"
            src={portrait}
            alt={person.name}
            onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')}
          />
        )}
        <div className="kat__obj-meta">
          <Heading level={1} chevron>
            {person.name}
          </Heading>
          <div className="kat__obj-actions">
            <Badge tone="blue">person</Badge>
            {locked && (
              <Badge tone="amber">
                <Lock size={11} /> {person.metadataLocked ? 'locked' : 'partly locked'}
              </Badge>
            )}
          </div>
        </div>
      </div>

      <Divider />
      <Tabs
        items={[
          { value: 'overview', label: 'overview' },
          { value: 'credits', label: <TabLabel tab="credits" rows={credits.data?.person?.credits} /> },
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className="kat__facet">
        {tab === 'credits' && (
          <CreditsTab onward={onward} retry={credits.refetch} credits={credits.data?.person?.credits ?? null} loading={credits.loading} error={credits.error} />
        )}
        {tab === 'overview' && (
          // the design system's facts: a fact with no value is its dash
          <Facts
            aria-label="overview"
            items={[
              { name: 'known for', value: person.knownForDepartment },
              { name: 'born', value: person.birthDate },
              { name: 'birthplace', value: person.birthPlace },
              ...(person.deathDate ? [{ name: 'died', value: person.deathDate }] : []),
              { name: 'also known as', value: person.alsoKnownAs.join(', ') },
              { name: 'sort name', value: person.sortName },
              {
                name: 'biography',
                value: person.biography.length ? (
                  <div className="kat__bio">
                    {person.biography.map((b) => (
                      <div key={b.language} className="kat__bio-entry">
                        <Badge tone="neutral">{b.language}</Badge>
                        <p className="kat__bio-text">{b.text}</p>
                      </div>
                    ))}
                  </div>
                ) : null,
              },
              { name: 'external ids', value: ids && <span className="kat__mono">{ids}</span> },
              { name: 'locked', value: <span className="kat__mono">{lockSummary(person.metadataLocked, person.lockedFields)}</span> },
              { name: 'read from tmdb', value: person.tmdbFetchedAt ? fmtTime(person.tmdbFetchedAt) : null },
              { name: 'modified', value: person.modifiedAt ? fmtTime(person.modifiedAt) : null },
            ]}
          />
        )}
      </div>
    </div>
  );
}

// Each title links to its item; an episode says which series (linked too) and
// where in it. episodes only when a credit counts any, as on a title's cast tab.
function CreditsTab({ credits, loading, error, retry, onward }: { onward: ListHandOver; credits: PersonCredit[] | null; loading: boolean; error: string | null; retry: () => void }) {
  if (error && !credits) return <ReadFailed what="the credits" error={error} onRetry={retry} />;
  if (!credits) {
    return loading ? <Loading what="loading credits…" /> : <Nothing title={EMPTY.credits} />;
  }
  const none = <span className="kat__muted">—</span>;
  const rows = credits.map(creditRow);
  // series, episode, year, job, character and episodes drop under the title as the table narrows (CREDITS_POPIN)
  const cols: DataTableColumn<CreditRow>[] = [
    {
      id: 'title',
      header: 'title',
      importance: 'high',
      cell: (r) => (
        <Link className="kat__break" to={`/item/${r.itemId}`} state={onward}>
          {r.title}
        </Link>
      ),
    },
    {
      id: 'series',
      header: 'series',
      importance: 'medium',
      cell: (r) =>
        r.series ? (
          <Link className="kat__break" to={`/item/${r.series.id}`} state={onward}>
            {r.series.title}
          </Link>
        ) : (
          none
        ),
    },
    { id: 'episode', header: 'episode', importance: 'medium', cell: (r) => (r.episode ? <span className="kat__mono">{r.episode}</span> : none) },
    { id: 'year', header: 'year', align: 'right', importance: 'low', cell: (r) => r.year ?? none },
    { id: 'role', header: 'role', importance: 'high', cell: (r) => <span className="kat__mono">{r.role}</span> },
    { id: 'job', header: 'job', importance: 'low', cell: (r) => r.job || none },
    { id: 'character', header: 'character', importance: 'low', cell: (r) => (r.character ? <span className="kat__break">{r.character}</span> : none) },
  ];
  if (hasEpisodeCounts(rows)) {
    cols.push({ id: 'episodeCount', header: 'episodes', align: 'right', importance: 'low', cell: (r) => <NumberCell value={r.episodeCount} /> });
  }
  return (
    <DataTable
      columns={cols}
      rows={rows}
      rowKey={(r) => r.id}
      aria-label="credits"
      popinBelow={CREDITS_POPIN}
      dense
      empty={<Nothing title={EMPTY.credits} />}
    />
  );
}
