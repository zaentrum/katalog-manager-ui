import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { sendsOnEnter } from './keys';
import {
  Table,
  DataTable,
  Badge,
  Button,
  Heading,
  Text,
  Tabs,
  Divider,
  Modal,
  Field,
  Input,
  Textarea,
  Status,
  EmptyState,
  Facts,
  NumberCell,
  KeepCase,
  Banner,
} from '@nalet/design-system';
import type { DataTableColumn, Fact, TableColumn } from '@nalet/design-system';
import { FIELDS_POPIN } from './tables';
import { FilesTable } from './FilesTable';
import { ArrowDown, ArrowLeft, ChevronLeft, ChevronRight, Sparkles, Package, CheckCircle2, Search, Pencil, Lock, Unlock, Trash2, FileVideo } from 'lucide-react';
import { Link, useLocation, useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router-dom';
import { backToList, handOverOf, tabOf, tabParamsOf, viewOfTitle, type ListHandOver } from '../lib/apps';
import { debounced, useCatalogStream } from '../lib/stream';
import { usePageView, useThingTitle } from './KatalogLayout';
import { hasCome, useArtwork } from '../lib/artwork';
import { useQuery } from '../lib/useQuery';
import { useGql } from '../lib/gql';
import { statusState } from './status';
import { statusShown, type CatalogStatus } from './catalogStatus';
import { episodeListText, placeName, seasonKey, seasonLabel, type AbsentEpisode, type EpisodeList } from './series';
import { noGaps, wordsClass } from './titles';
import { sizeText } from './compliance';
import { Deleted } from './CatalogList';
import { fmtCount } from './numbers';
import { episodeLabel, fromItem, hasEpisodeCounts } from './people';
import { episodeStateText } from './processing';
import { comesBack } from './listPlace';
import { SeriesSeasons } from './SeriesSeasons';
import { StepTimeline } from './StepTimeline';
import { TitleWaits } from './TitleWaits';
import { useTitleMove, type TitleMove } from './TitleMove';
import { confirmsTitle, deletesFromDisk, noticeFrom, type DeleteFiles, type DeleteResult, type DeletionNotice } from './deletion';
import { CHANGED_SINCE, changedSince, chosen, deleteLabel, deleteMutation, notSent } from './removal';
import { RemovalBody, RemovalResult, useRemovalPreview } from './RemovalDialog';
import { codeOf } from '../lib/errors';
import { canReencode, reencodeDialogFacts, reencodeFacts, reencodeOutcome, type ReencodeResult } from './reencode';
import { afterDelete, titleDeleted } from './outcome';
import { TrackLanguages } from './TrackLanguages';
import { useDialog, useOutcome } from './useOutcome';
import { Nothing } from './States';
import { CouldNot, PageLoading } from './ViewStates';
import { PathText } from './PathText';
import { noPlaces, oneText, placeOf, withoutPlaces } from './files';
import { ITEM_STORAGE_Q } from './storages';
import { EMPTY, FIELD_ACTIONS, FILE_WORDS as FW, IDENTIFY_FACT, LOCKED, LOCKING_EDIT_FACTS, MATCH_WORDS, MISSING_WORDS as MW, SERIES_WORDS as SW, STORAGE_WORDS, TITLES_WORDS, TITLE_GONE, VIEW_WORDS, OPTIONAL, PARTLY_REENCODED, REMOVAL_WORDS, TOASTS, couldnt, enrichAnswer, packageAnswer, validateAnswer, type Answer } from './words';
import { hasTracks } from './tracks';
import { FieldsDialog } from './FieldsDialog';
import { DescribeByHand } from './DescribeByHand';
import { useMatchByHand } from './MatchByHand';
import { MATCH_STATE_QUERY, matchable, noMatching, type MatchState, type TitleMatch } from './match';
import { FIELDS, FIELDS_SELECTION, fieldName, sourceWord, valueOf, withoutFields, type Sources } from './fields';
import { TabLabel } from './TabLabel';
import { countUnread, withoutCounts } from './tabs';

interface Step {
  step: string;
  status: string;
  attempts: number | null;
  error: string | null;
  finishedAt: string | null;
}
interface Asset {
  path: string;
  // from a katalog-manager that says where a file lies
  storage?: string | null;
  storagePath?: string;
  kind: string | null;
  codec: string | null;
  resolution: string | null;
  sizeMB: number | null;
  audioCodec: string | null;
  audioChannels: number | null;
}
interface Segment {
  kind: string;
  startMs: number;
  endMs: number;
  source: string;
  confidence: number | null;
}
interface Chapter {
  ordinal: number | null;
  title: string | null;
  startMs: number;
  endMs: number;
}
interface Trailer {
  site: string | null;
  title: string | null;
  url: string;
  downloadedAt: string | null;
}
// A credit, as katalog-manager lists a title's people: by role, then order,
// then name. job, character, order and episodeCount are what TMDB says of it,
// null when unknown (an actor has no job; crew plays no character; only a
// series' credits count episodes).
interface Credit {
  id: string;
  role: string;
  job: string | null;
  character: string | null;
  order: number | null;
  episodeCount: number | null;
  person: { id: string; name: string };
}
interface Item {
  id: string;
  type: string;
  title: string;
  year: number | null;
  tagline: string | null;
  rating: number | null;
  description: string | null;
  posterUrl: string | null;
  runtimeMin: number | null;
  isPackaged: boolean;
  metadataLocked: boolean;
  overallStatus: { overallStatus: string | null; doneCount: number | null; totalSteps: number | null } | null;
  processingSteps: Step[];
  assets: Asset[];
  segments: Segment[];
  chapters: Chapter[];
  trailerLinks: Trailer[];
  genres: { name: string }[];
  people: Credit[];
  tags: string[];
  externalIds: { source: string; externalId: string }[];
  diagnostics: { sourcePath: string | null; sourceStorage?: string | null; sourceStoragePath?: string | null; sourceSize: number | null; notes: string | null } | null;
  // the counts of the tabs that read their rows only when they open, from a
  // katalog-manager that counts them; null where the type has none
  episodeCount?: number | null;
  trackCount?: number | null;
  // the fields' sources, from a katalog-manager that has them
  sortTitle?: string | null;
  originalTitle?: string | null;
  ageRating?: { minAge: number | null; minAgeOverride: number | null; effectiveMinAge?: number | null } | null;
  fieldSources?: Sources | null;
  // the title's status and a series' numbers, from a katalog-manager that
  // says them
  catalogStatus?: CatalogStatus | null;
  backdropUrl?: string | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  seasonCount?: number | null;
  readyEpisodeCount?: number | null;
  goneEpisodeCount?: number | null;
  episodeBytes?: number | null;
  series?: { id: string; title: string } | null;
  previousEpisode?: Neighbour | null;
  nextEpisode?: Neighbour | null;
  // a series' missing episodes, from a katalog-manager that keeps the lists
  gapCount?: number | null;
  episodeList?: EpisodeList | null;
}
interface Neighbour {
  id: string;
  seasonNumber: number | null;
  episodeNumber: number | null;
}

const VIEWS_SELECTION = `catalogStatus seasonCount readyEpisodeCount goneEpisodeCount episodeBytes series { id title } previousEpisode { id seasonNumber episodeNumber } nextEpisode { id seasonNumber episodeNumber }`;
// a katalog-manager older than them refuses the title that asks for them
const withoutViews = (error: string | null | undefined) =>
  !!error && /Cannot query field "(catalogStatus|seasonCount|readyEpisodeCount|goneEpisodeCount|episodeBytes|series|previousEpisode|nextEpisode)" on type "Item"/.test(error);

// a series' missing episodes, which a katalog-manager older than the episode
// lists refuses (noGaps)
const LISTS_SELECTION = `gapCount episodeList { state readAt absent { seasonNumber episodeNumber title airDate aired } unlisted }`;
// one empty list each, so that the seasons are not worked out again each draw
const NO_ABSENT: AbsentEpisode[] = [];
const NO_UNLISTED: string[] = [];

const ITEM_Q = `query Item($id: ID!) {
  item(id: $id) {
    id type title year tagline rating description posterUrl runtimeMin isPackaged metadataLocked
    ${FIELDS_SELECTION}
    overallStatus { overallStatus doneCount totalSteps }
    processingSteps { step status attempts error finishedAt }
    assets { id path kind codec resolution sizeBytes sizeMB audioCodec audioChannels storage storagePath }
    segments { kind startMs endMs source confidence }
    chapters { ordinal title startMs endMs }
    trailerLinks { site title url downloadedAt }
    people { id role job character order episodeCount person { id name } }
    externalIds { source externalId }
    diagnostics { sourcePath sourceSize notes sourceStorage sourceStoragePath }
    episodeCount trackCount
    backdropUrl seasonNumber episodeNumber ageRating { effectiveMinAge }
    ${VIEWS_SELECTION}
    ${LISTS_SELECTION}
  }
}`;
// the query as a katalog-manager takes it that is older than the counts, than
// the fields' sources, than a file's storage, or than the episode lists
function itemQuery(counted: boolean, sourced: boolean, viewed: boolean, placed: boolean, listed: boolean): string {
  const whole = listed ? ITEM_Q : ITEM_Q.replace(LISTS_SELECTION, '');
  const asked = placed ? whole : withoutPlaces(whole);
  const known = viewed ? asked : asked.replace(VIEWS_SELECTION, '');
  const q = counted ? known : known.replace('episodeCount trackCount', '');
  return sourced ? q : q.replace(FIELDS_SELECTION, 'title year tagline description genres { name } tags');
}

const REENCODE = `mutation($id:ID!){ reencodeItem(id:$id){ itemId titles reencoded busy notSent message } }`;

function ms(t: number): string {
  const s = Math.floor(t / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

// The item page, afresh for each item: a link from a series to one of its
// episodes opens the episode on its overview, its dialogs closed.
export function ItemDetail() {
  const { id = '' } = useParams();
  return <ItemPage key={id} id={id} />;
}

// what a failed button of the title's page says it couldn't do
const THE_TITLE = 'the title';

function ItemPage({ id }: { id: string }) {
  const nav = useNavigate();
  // A series' structure passes the series it was opened from; a deep link
  // has none.
  const loc = useLocation();
  const from = fromItem(loc.state);
  // whether the page was come back to, as it was when it opened
  const navigation = useNavigationType();
  const [returning] = useState(() => comesBack(navigation, loc.state));
  const [params, setParams] = useSearchParams();
  const gql = useGql();
  // A katalog-manager older than the counts refuses a title that asks for
  // them: from then on it is read without them, and its two tabs have none.
  const [uncounted, setUncounted] = useState(false);
  // as is one older than the fields' sources: the page then shows no sources
  // and edits as it did before them
  const [unsourced, setUnsourced] = useState(false);
  // as is one older than the title's status and a series' numbers
  const [unviewed, setUnviewed] = useState(false);
  // as is one older than a file's storage and the path within it, as each of
  // the older ones above is too
  const [unplaced, setUnplaced] = useState(false);
  // and one older than the episode lists: the page then has no missing
  // episodes. It is older than none of the above without being older than this.
  const [unlisted, setUnlisted] = useState(false);
  const newest = !unplaced && !unviewed && !uncounted && !unsourced;
  // A count that can't be read leaves its tab without one, not the page
  // without the title.
  const { data, loading, error, refetch, amend } = useQuery<{ item: Item | null }>(itemQuery(!uncounted, !unsourced, !unviewed && !uncounted && !unsourced, newest, !unlisted && newest), { id }, [id], countUnread);
  // the refusal is no error to show
  const uncountable = withoutCounts(error);
  const unsourceable = withoutFields(error);
  const unviewable = withoutViews(error);
  const unplaceable = noPlaces(error);
  const unlistable = noGaps(error);
  const refused = uncountable || unsourceable || unviewable || unplaceable || unlistable;
  useEffect(() => {
    if (unplaceable) setUnplaced(true);
    if (unviewable) setUnviewed(true);
    if (uncountable) setUncounted(true);
    if (unsourceable) setUnsourced(true);
    if (unlistable) setUnlisted(true);
  }, [uncountable, unsourceable, unviewable, unplaceable, unlistable]);
  const [busy, setBusy] = useState<string | null>(null);
  // the page's own outcome; each dialog has its own, so a failure shows inside it
  const outcome = useOutcome();
  const [identifyOpen, setIdentifyOpen] = useState(false);
  const [idTitle, setIdTitle] = useState('');
  const [idTmdb, setIdTmdb] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [edTitle, setEdTitle] = useState('');
  const [edYear, setEdYear] = useState('');
  const [edTagline, setEdTagline] = useState('');
  const [edDescription, setEdDescription] = useState('');
  const [delOpen, setDelOpen] = useState(false);
  // Nothing goes from disk unless the admin ticks it: the media files cannot
  // be brought back.
  const [delFiles, setDelFiles] = useState(false);
  const [delPackages, setDelPackages] = useState(false);
  const [delTyped, setDelTyped] = useState('');
  // what a delete would take, read while its dialog is open
  const removal = useRemovalPreview(id, delOpen);
  // the last refusal's code, and the episodes the dialog showed then
  const [sendRefused, setSendRefused] = useState<{ code: string | null; before: number | null } | null>(null);
  // a removal done in part, shown in the dialog until it is left
  const [partly, setPartly] = useState<{ notice: DeletionNotice; result: DeleteResult; asked: DeleteFiles } | null>(null);
  const delBody = useRef<HTMLDivElement>(null);
  const partlyShown = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (partly) partlyShown.current?.focus();
  }, [partly]);
  // What had the focus may go with a change of the delete dialog (a send
  // turns its button off, an answer replaces the form): the focus stays in
  // the dialog, never on the page behind it.
  useEffect(() => {
    if (!delOpen) return;
    const dialog = delBody.current?.closest<HTMLElement>('[role="dialog"]');
    const at = document.activeElement;
    if (dialog && (!dialog.contains(at) || at?.matches(':disabled'))) dialog.focus();
  });
  const [reOpen, setReOpen] = useState(false);
  const [describing, setDescribing] = useState(false);
  // how the title is matched, and whether this katalog-manager matches by
  // hand: one that doesn't refuses the question, and the page stays with
  // identify and without a banner of the match
  const matching = useQuery<{ item: MatchState | null }>(MATCH_STATE_QUERY, { id }, [id]);
  // the pictures keep their addresses when a title is matched anew
  const [pictures, setPictures] = useState(0);

  // Every dialog's send is the view's, as in the other views (useDialog): its
  // own busy flag, which no other action of the page resets, so a dialog left
  // and opened again still shows the send under way and sends nothing a
  // second time; its failure in the dialog while it is open, the page's once
  // it was left. Save and unlock are one dialog's, so they share one hook and
  // each blocks the other.
  // The gate of each is named by its action and this title, and outlives the
  // view: leaving the page and coming back meets the send still under way.
  // A visit entered again while its first one's send runs: where that send
  // is done, the dialog open here closes and the page reads again, as the
  // first visit's would have.
  const identifyDialog = useDialog(identifyOpen, outcome.sink, `identify ${id}`, () => {
    setIdentifyOpen(false);
    refetch();
  });
  const editDialog = useDialog(editOpen, outcome.sink, `edit ${id}`, () => {
    setEditOpen(false);
    refetch();
  });
  const deleteDialog = useDialog(delOpen, outcome.sink, `delete ${id}`, () => setDelOpen(false));
  const reencodeDialog = useDialog(reOpen, outcome.sink, `re-encode ${id}`, () => {
    setReOpen(false);
    refetch();
  });
  // which of the edit dialog's two buttons is sending (its loading state)
  const [editing, setEditing] = useState<'save' | 'unlock' | null>(null);

  // the title, or its series, was matched or described by hand: all of the
  // page is read again
  function rematched() {
    refetch();
    matching.refetch();
    setPictures((n) => n + 1);
  }
  const describeDialog = useDialog(describing, outcome.sink, `describe ${id}`, () => {
    setDescribing(false);
    rematched();
  });
  const match = useMatchByHand(outcome.sink, rematched, removedByMatch);
  // the title went with its wrong file (K.C51): as after delete, to where the
  // title was, which says what was removed; a page left meanwhile stays
  function removedByMatch(notice: DeletionNotice, startedOn: string) {
    titleDeleted.fire();
    if (window.location.pathname === startedOn) nav(afterward, { replace: true, state: { ...onward, deleted: notice } });
  }

  const item = data?.item;
  // whether the catalog says where the title's fields come from
  const sourced = !!item?.fieldSources;
  useThingTitle(item?.title);
  const isSeries = item?.type === 'series';
  // its move to another storage; one that is over changed where its files lie
  const move = useTitleMove(id, item?.type, outcome, refetch);
  // an episode with its series has a page of its own; without one, a title's
  const isEpisode = item?.type === 'episode' && !!item.series;
  // the view the title belongs to, and the list it was opened from
  const handOver = handOverOf(loc.state);
  const view = item ? viewOfTitle(item.type, item.series !== null) : null;
  usePageView(view);
  const backHref = backToList(loc.state, view ?? handOver?.view ?? 'movies');
  const toView = () => nav(backHref, { state: { restore: true } });
  // what a title opened from here needs to lead back
  const onward: ListHandOver | null = view ? { view, list: handOver?.view === view ? handOver.list : '' } : handOver;
  // The poster takes the bearer token like any API call (see useArtwork); an
  // episode shows the picture of its row on the series' page, its frame or
  // still.
  const pictureUrl = (isEpisode ? item?.backdropUrl : item?.posterUrl) ?? null;
  const poster = useArtwork(pictureUrl, pictures);
  // A picture that came before holds its room while it loads again, so a page
  // come back to is as high as it was when it is scrolled there.
  const framed = isEpisode || !!poster || hasCome(pictureUrl);

  // A movie, a series or an episode of a series is matched by hand (an
  // episode's dialog leads to its series'); any other title, and every title of
  // an older katalog-manager, has identify.
  // Neither button stands until it is known which.
  const olderMatching = noMatching(matching.error);
  const byHand = !!item && matchable(item.type, isEpisode);
  const matchesByHand = byHand && !olderMatching && (matching.data !== null || matching.error !== null);
  const identifies = !!item && (!byHand || olderMatching);
  const openMatch = () => match.open(item!.id);
  const openDescribe = () => {
    describeDialog.clear();
    outcome.clear();
    setDescribing(true);
  };
  // what the address asks to open (a link from elsewhere), once it is known
  // that it can; it opens once
  const opens = params.get('open');
  useEffect(() => {
    if (!opens || !matchesByHand) return;
    if (opens === 'match') openMatch();
    if (opens === 'describe' && !isEpisode) openDescribe();
    const rest = new URLSearchParams(params);
    rest.delete('open');
    setParams(rest, { replace: true, state: loc.state });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opens, matchesByHand]);

  // The banner's buttons go with the banner once the title is matched or
  // described: the focus, where it was on one, goes to the head's button.
  const headMatch = useRef<HTMLButtonElement>(null);
  const shownMatch = matching.data?.item?.match;
  useEffect(() => {
    if (pictures && document.activeElement === document.body) headMatch.current?.focus();
  }, [pictures, shownMatch]);

  // a series' and an episode's page read again as the catalog changes
  const again = useMemo(() => debounced(refetch, 1200), [refetch]);
  useCatalogStream(again, isSeries || isEpisode);

  // the series' own tabs, under its seasons: an address that names one opens
  // with them in view
  const tabsBox = useRef<HTMLDivElement>(null);
  const toTabs = () => {
    tabsBox.current?.scrollIntoView?.({ block: 'start' });
    // the tabs stand after their heading, which is what tabsBox holds
    page.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
  };
  const loaded = !!item;
  // the tab the address named as the page opened
  const namedTab = useRef(params.get('tab'));
  const seasonsStand = () => {
    if (namedTab.current && namedTab.current !== 'episodes') tabsBox.current?.scrollIntoView?.({ block: 'start' });
  };

  // a page opens at its top, whatever was scrolled where it was opened from;
  // and a button before or after an episode keeps the focus on the next page
  const page = useRef<HTMLDivElement>(null);
  const before = useRef<HTMLButtonElement>(null);
  const after = useRef<HTMLButtonElement>(null);
  const stepped = (loc.state as { step?: 'previous' | 'next' } | null)?.step;
  useEffect(() => {
    if (!loaded) return;
    const content = page.current?.closest<HTMLElement>('.nc-applayout__content');
    if (content) content.scrollTop = 0;
    if (!stepped) return;
    const [first, other] = stepped === 'next' ? [after, before] : [before, after];
    (first.current ?? other.current)?.focus();
  }, [loaded, stepped]);

  // A button of the head: its answer is a toast where it was done, else the
  // banner asked (the action and "the title") with the server's words under
  // details.
  async function run(label: string, asked: string, mutation: string, answer: (d: Record<string, unknown>) => Answer) {
    setBusy(label);
    try {
      const ok = await outcome.attempt(asked, async () => answer(await gql<Record<string, unknown>>(mutation, { id })));
      if (ok) refetch();
    } finally {
      setBusy(null);
    }
  }

  // Enter in a one-line field of a dialog sends it, as its send button does.
  const enterSends = (busy: boolean, send: () => void) => (e: KeyboardEvent<HTMLElement>) => {
    if (!sendsOnEnter(e.nativeEvent, busy)) return;
    e.preventDefault();
    send();
  };

  // Manual match: re-search TMDB with a corrected title and/or pin a TMDB id.
  async function submitIdentify() {
    // the dialog closes only where it matched; else it stays as typed, with the failure in it
    const ok = await identifyDialog.send(couldnt('match', THE_TITLE), async () => {
      const d = await gql<Record<string, unknown>>(
        `mutation($id:ID!,$title:String,$tmdbId:Int){ identify(id:$id,title:$title,tmdbId:$tmdbId){ status message } }`,
        { id, title: idTitle.trim() || null, tmdbId: idTmdb.trim() ? parseInt(idTmdb.trim(), 10) : null },
      );
      return enrichAnswer(d.identify as { status: string; message?: string }, TOASTS.matched);
    }, () => setIdentifyOpen(false));
    if (ok) refetch();
  }

  // The edit of a katalog-manager without the fields' sources. Saving locks the
  // item so the enricher never overwrites the operator's own
  // title/year/tagline/description; unlock lets it refresh again.
  async function submitEdit() {
    // the dialog closes only where it saved; else it stays as typed, with the failure in it
    const ok = await editDialog.send(couldnt('save', THE_TITLE), async () => {
      setEditing('save');
      try {
        await gql<Record<string, unknown>>(
          `mutation($id:ID!,$input:ItemInput!){ updateItem(id:$id,input:$input){ id } }`,
          {
            id,
            input: {
              title: edTitle.trim() || null,
              year: edYear.trim() ? parseInt(edYear.trim(), 10) : null,
              tagline: edTagline,
              description: edDescription,
              metadataLocked: true,
            },
          },
        );
        return { done: true, text: TOASTS.saved };
      } finally {
        setEditing(null);
      }
    }, () => setEditOpen(false));
    if (ok) refetch();
  }

  async function unlockMetadata() {
    // unlock is a button of the edit dialog: it closes only where it unlocked
    const ok = await editDialog.send(couldnt('unlock', THE_TITLE), async () => {
      setEditing('unlock');
      try {
        await gql<Record<string, unknown>>(
          `mutation($id:ID!,$input:ItemInput!){ updateItem(id:$id,input:$input){ id } }`,
          { id, input: { metadataLocked: false } },
        );
        return { done: true, text: TOASTS.unlocked };
      } finally {
        setEditing(null);
      }
    }, () => setEditOpen(false));
    if (ok) refetch();
  }

  // where a delete leads: an episode to its series with its season open, any
  // other title to its view
  const afterward = isEpisode ? `/item/${item!.series!.id}?season=${seasonKey(item!.seasonNumber)}` : backHref;

  // Remove the item (a series or a season with its episodes), and its files
  // from disk where ticked. All went: back to the catalog list, which says
  // what was deleted. Done in part: the dialog stays and shows what was kept
  // or failed. A failed delete keeps the dialog open with the error in it.
  async function submitDelete() {
    if (!item || removal.preview.state === 'loading') return;
    const asked = chosen({ files: delFiles, packages: delPackages }, removal.preview);
    if (deletesFromDisk(asked) && !confirmsTitle(delTyped, item.title)) return;
    // what the dialog shows as going; null where katalog-manager couldn't say
    const told = removal.preview.state === 'ready' ? removal.preview.preview : null;
    // the page the delete is sent from: it takes the admin to the list only
    // where the admin is still on it when the answer comes
    const startedOn = window.location.pathname;
    setSendRefused(null);
    await deleteDialog.sendDelete(
      couldnt('delete', THE_TITLE),
      item.title,
      asked,
      async () => {
        try {
          // with files ticked, what goes is read again: nothing is sent where
          // it is no longer what the dialog showed
          if (told && deletesFromDisk(asked) && changedSince(told, await removal.reread())) throw notSent();
          const d = await gql<{ deleteItem: DeleteResult }>(deleteMutation(!!told), {
            id,
            f: asked.files,
            p: asked.packages,
            ...(told ? { n: told.episodes } : {}),
          });
          return d.deleteItem;
        } catch (e) {
          const code = codeOf(e);
          setSendRefused({ code, before: told?.episodes ?? null });
          // the title is not what the dialog showed: what goes is read
          // again (the dialog's own refusal has it), and the admin decides
          // again, the title typed anew
          const stale = code === 'EPISODES_CHANGED' || code === 'REMOVAL_UNFINISHED';
          if (stale || code === CHANGED_SINCE) setDelTyped('');
          if (stale) removal.reload();
          if (code === 'REMOVAL_UNFINISHED') refetch();
          throw e;
        }
      },
      afterDelete(startedOn, () => window.location.pathname, {
        close: () => setDelOpen(false),
        toList: (state) => nav(afterward, { replace: true, state: { ...onward, ...state } }),
        listChanged: () => titleDeleted.fire(),
        show: (notice, result) => setPartly({ notice, result, asked }),
      }),
    );
  }

  // The delete dialog left: after a removal done in part the title is gone
  // or changed, and the list says it too.
  function closeDelete() {
    setDelOpen(false);
    if (!partly) return;
    setPartly(null);
    nav(afterward, { replace: true, state: { ...onward, deleted: partly.notice } });
  }

  // Encode the title again (a series' episodes) with the instance's current
  // pipeline settings. Every title started: the dialog closes, a toast. Some
  // started and others left alone (busy, not sent): the dialog closes, the
  // page's banner has the counts. None started, or the send failed: the
  // dialog stays open with the failure in it.
  async function submitReencode() {
    await reencodeDialog.send(
      couldnt('re-encode', THE_TITLE),
      async () => {
        const d = await gql<{ reencodeItem: ReencodeResult }>(REENCODE, { id });
        const how = reencodeOutcome(d.reencodeItem);
        if (how === 'none') return { done: false, text: '', details: d.reencodeItem.message || null };
        if (how === 'partly') return { done: true, text: '', partly: { text: PARTLY_REENCODED, facts: reencodeFacts(d.reencodeItem) } };
        return { done: true, text: TOASTS.reencoding };
      },
      () => {
        setReOpen(false);
        refetch();
      },
    );
  }

  const backButton = (
    <Button size="sm" leading={<ArrowLeft size={14} />} onClick={toView}>
      {TITLES_WORDS.back}
    </Button>
  );
  if ((loading || refused) && !item) return <PageLoading what="Loading the title" />;
  if (error && !item) return <CouldNot what="the title" error={error} onRetry={refetch} size="lg" headingLevel={2} back={backButton} />;
  if (!item) {
    return (
      <EmptyState
        illustration="unknown"
        size="lg"
        title={TITLE_GONE}
        actions={backButton}
      />
    );
  }

  const TABS = [
    { value: 'overview', label: 'overview' },
    { value: 'steps', label: <TabLabel tab="steps" rows={item.processingSteps} /> },
    { value: 'assets', label: <TabLabel tab="assets" rows={item.assets} /> },
    ...(hasTracks(item.type) ? [{ value: 'tracks', label: <TabLabel tab="tracks" count={item.trackCount} /> }] : []),
    { value: 'media', label: <TabLabel tab="media" rows={item.segments} /> },
    { value: 'chapters', label: <TabLabel tab="chapters" rows={item.chapters} /> },
    { value: 'trailers', label: <TabLabel tab="trailers" rows={item.trailerLinks} /> },
    { value: 'cast', label: <TabLabel tab="cast" rows={item.people} /> },
    { value: 'diagnostics', label: 'diagnostics' },
  ];
  // the tab is in the address, by the section's name: a link opens the page
  // on it
  const tab = tabOf(params, TABS.map((t) => t.value));
  const setTab = (t: string) => {
    const next = tabParamsOf(t);
    const season = params.get('season');
    if (season !== null) next.set('season', season);
    setParams(next, { replace: true, state: loc.state });
  };
  const status = item.catalogStatus ? statusShown(item.catalogStatus, item.type) : null;
  const overall = item.overallStatus?.overallStatus;
  const deleted = isSeries ? noticeFrom(loc.state) : null;
  const age = item.ageRating?.effectiveMinAge;
  // a series' numbers, as its table has them; what is not known is left out,
  // but the missing episodes read "—" where unknown, and the last fact says why
  const episodeList = item.episodeList;
  const numbers: Fact[] = isSeries
    ? [
        [SW.seasons, item.seasonCount == null ? null : fmtCount(item.seasonCount)],
        [SW.episodes, item.episodeCount == null ? null : fmtCount(item.episodeCount)],
        [MW.missing, !episodeList ? null : item.gapCount == null ? '—' : fmtCount(item.gapCount)],
        [SW.ready, item.readyEpisodeCount == null ? null : fmtCount(item.readyEpisodeCount)],
        [SW.filesGone, item.goneEpisodeCount == null ? null : fmtCount(item.goneEpisodeCount)],
        [SW.size, item.episodeBytes == null ? null : sizeText(item.episodeBytes)],
        [SW.genres, item.genres.length ? item.genres.map((g) => g.name).join(', ') : null],
        [SW.age, age == null ? null : String(age)],
        [MW.episodeList, episodeList ? episodeListText(episodeList) : null],
      ].flatMap(([name, value]) => (value === null ? [] : [{ name: name as string, value: value as string }]))
    : [];
  // the episode before or after, a button named by its place
  const neighbour = (to: Neighbour | null | undefined, step: 'previous' | 'next') => {
    if (!to) return null;
    const place = placeName(to);
    const word = step === 'next' ? SW.next : SW.previous;
    return (
      <Button
        ref={step === 'next' ? after : before}
        size="sm"
        variant="default"
        aria-label={place ? `${word} ${place}` : word}
        leading={step === 'previous' ? <ChevronLeft size={14} /> : undefined}
        trailing={step === 'next' ? <ChevronRight size={14} /> : undefined}
        onClick={() => nav(`/item/${to.id}`, { state: { ...onward, step } })}
      >
        {place ? <KeepCase>{place}</KeepCase> : word}
      </Button>
    );
  };

  // what the delete dialog's boxes take from disk, and its button
  const delAsked = chosen({ files: delFiles, packages: delPackages }, removal.preview);
  const delFromDisk = deletesFromDisk(delAsked);
  const delLabel = sendRefused?.code === 'CATALOG_BUSY' ? REMOVAL_WORDS.tryAgain : deleteLabel(item.type, delAsked);
  const delWaits = removal.preview.state === 'loading';

  return (
    <div ref={page}>
      {deleted && <Deleted notice={deleted} onDismiss={() => nav({ pathname: loc.pathname, search: loc.search }, { replace: true, state: handOver })} />}
      {isEpisode ? (
        <div className="kat__episode-nav">
          <div className="kat__way-back">
            <Button variant="ghost" size="sm" leading={<ArrowLeft size={14} />} onClick={() => nav(`/item/${item.series!.id}`, { state: { ...onward, restore: true } })}>
              <KeepCase>{item.series!.title}</KeepCase>
            </Button>
            <span className="kat__muted" aria-hidden="true">
              /
            </span>
            <Button variant="ghost" size="sm" onClick={() => nav(`/item/${item.series!.id}?season=${seasonKey(item.seasonNumber)}`, { state: onward })}>
              {seasonLabel(item.seasonNumber)}
            </Button>
          </div>
          <div className="kat__neighbours">
            {neighbour(item.previousEpisode, 'previous')}
            {neighbour(item.nextEpisode, 'next')}
          </div>
        </div>
      ) : (
        <Button variant="ghost" size="sm" leading={<ArrowLeft size={14} />} onClick={() => (from ? nav(`/item/${from.id}`, { state: onward }) : toView())}>
          {from ? <KeepCase>{from.title}</KeepCase> : VIEW_WORDS[view!].heading}
        </Button>
      )}

      <div className={isEpisode ? 'kat__obj-head kat__obj-head--episode' : 'kat__obj-head'}>
        {framed && (
          <div className={isEpisode ? 'kat__obj-still' : 'kat__obj-poster'}>
            {poster && <img src={poster} alt="" onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')} />}
          </div>
        )}
        <div className="kat__obj-meta">
          {/* a series' title of one very long word breaks inside it rather
              than widen the page */}
          <Heading level={1} chevron className={isSeries ? wordsClass(item.title) : undefined}>
            {item.title}
          </Heading>
          <div className="kat__obj-actions">
            <Badge tone="blue">{item.type}</Badge>
            {isEpisode && placeName(item as Neighbour) && (
              <Badge tone="neutral">
                <KeepCase>{episodeLabel(item.seasonNumber, item.episodeNumber)}</KeepCase>
              </Badge>
            )}
            {item.year != null && <Badge tone="neutral">{item.year}</Badge>}
            {item.rating != null && <Badge tone="neutral">★ {item.rating}</Badge>}
            {item.isPackaged && !isSeries && (
              <Badge tone="green" dot>
                packaged
              </Badge>
            )}
            {item.metadataLocked && (
              <Badge tone="amber">
                <Lock size={11} /> {LOCKED}
              </Badge>
            )}
            {status ? (
              <Status state={status.state} text={status.text} />
            ) : (
              overall && <Status state={statusState(overall)} text={episodeStateText(overall)} />
            )}
          </div>
          {numbers.length > 0 && <Facts className="kat__facts-row" items={numbers} aria-label={SW.series} />}
          <TitleWaits itemId={item.id} shown={tab !== 'steps'} onNote={move.note} />
          {move.head}
          {item.tagline && <Text variant="muted">{item.tagline}</Text>}
          <div className="kat__obj-actions">
            {isSeries && (
              <Button size="sm" variant="ghost" trailing={<ArrowDown size={14} />} onClick={toTabs}>
                {SW.details}
              </Button>
            )}
            <Button
              size="sm"
              leading={<Sparkles size={14} />}
              loading={busy === 'enrich'}
              onClick={() => run('enrich', couldnt('enrich', THE_TITLE), `mutation($id:ID!){ enrichOne(id:$id){ status message } }`, (d) =>
                enrichAnswer(d.enrichOne as { status: string; message?: string }, TOASTS.enriched),
              )}
            >
              enrich
            </Button>
            {matchesByHand && (
              <Button ref={headMatch} size="sm" variant="default" leading={<Search size={14} />} onClick={openMatch}>
                {MATCH_WORDS.matchByHand}
              </Button>
            )}
            {identifies && (
              <Button
                size="sm"
                variant="default"
                leading={<Search size={14} />}
                onClick={() => {
                  setIdTitle(item.title ?? '');
                  setIdTmdb('');
                  identifyDialog.clear();
                  outcome.clear();
                  setIdentifyOpen(true);
                }}
              >
                identify
              </Button>
            )}
            {match.node}
            {describing && (
              <DescribeByHand
                id={item.id}
                busy={describeDialog.busy}
                banner={describeDialog.banner}
                clear={describeDialog.clear}
                send={describeDialog.send}
                onClose={() => setDescribing(false)}
                onChanged={rematched}
              />
            )}
            <Button
              size="sm"
              variant="default"
              leading={<Pencil size={14} />}
              onClick={() => {
                setEdTitle(item.title ?? '');
                setEdYear(item.year != null ? String(item.year) : '');
                setEdTagline(item.tagline ?? '');
                setEdDescription(item.description ?? '');
                editDialog.clear();
                outcome.clear();
                setEditOpen(true);
              }}
            >
              edit
            </Button>
            {editOpen && sourced && (
              <FieldsDialog
                item={item}
                busy={editDialog.busy}
                banner={editDialog.banner}
                send={editDialog.send}
                onAnswer={(answered) => amend((d) => (d.item ? { item: { ...d.item, ...answered } } : d))}
                onClose={() => setEditOpen(false)}
                unlock={{ sending: editing === 'unlock', run: () => void unlockMetadata() }}
              />
            )}
            {editOpen && !sourced && (
              <Modal
                open
                onClose={() => setEditOpen(false)}
                title="edit metadata"
                footer={
                  <>
                    {item.metadataLocked && (
                      <Button
                        variant="ghost"
                        size="sm"
                        leading={<Unlock size={13} />}
                        loading={editing === 'unlock'}
                        disabled={editDialog.busy}
                        onClick={() => void unlockMetadata()}
                      >
                        unlock
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" onClick={() => setEditOpen(false)}>
                      cancel
                    </Button>
                    <Button size="sm" loading={editing === 'save'} disabled={editDialog.busy} onClick={submitEdit}>
                      save
                    </Button>
                  </>
                }
              >
                <div className="kat__form">
                  {editDialog.banner}
                  <Facts items={LOCKING_EDIT_FACTS} aria-label="saving" />
                  <Field label="title">
                    <Input value={edTitle} disabled={editDialog.busy} onChange={(e) => setEdTitle(e.target.value)} onKeyDown={enterSends(editDialog.busy, submitEdit)} />
                  </Field>
                  <Field label="year">
                    <Input value={edYear} disabled={editDialog.busy} onChange={(e) => setEdYear(e.target.value)} onKeyDown={enterSends(editDialog.busy, submitEdit)} inputMode="numeric" placeholder="e.g. 2019" />
                  </Field>
                  <Field label="tagline">
                    <Input value={edTagline} disabled={editDialog.busy} onChange={(e) => setEdTagline(e.target.value)} onKeyDown={enterSends(editDialog.busy, submitEdit)} />
                  </Field>
                  <Field label="description">
                    <Textarea value={edDescription} rows={6} disabled={editDialog.busy} onChange={(e) => setEdDescription(e.target.value)} placeholder="your own synopsis for this show / movie…" />
                  </Field>
                </div>
              </Modal>
            )}
            {identifyOpen && (
              <Modal
                open
                onClose={() => setIdentifyOpen(false)}
                title="identify"
                footer={
                  <>
                    <Button variant="ghost" size="sm" onClick={() => setIdentifyOpen(false)}>
                      cancel
                    </Button>
                    <Button size="sm" loading={identifyDialog.busy} onClick={submitIdentify}>
                      match
                    </Button>
                  </>
                }
              >
                <div className="kat__form">
                  {identifyDialog.banner}
                  <Facts items={[IDENTIFY_FACT]} aria-label="identify" />
                  <Field label="title">
                    <Input value={idTitle} disabled={identifyDialog.busy} onChange={(e) => setIdTitle(e.target.value)} onKeyDown={enterSends(identifyDialog.busy, submitIdentify)} placeholder="Big Buck Bunny" />
                  </Field>
                  <Field label="tmdb id" hint={OPTIONAL}>
                    <Input value={idTmdb} disabled={identifyDialog.busy} onChange={(e) => setIdTmdb(e.target.value)} onKeyDown={enterSends(identifyDialog.busy, submitIdentify)} placeholder="e.g. 10378" inputMode="numeric" />
                  </Field>
                </div>
              </Modal>
            )}
            <Button
              size="sm"
              variant="ghost"
              leading={<Trash2 size={14} />}
              onClick={() => {
                setDelFiles(false);
                setDelPackages(false);
                setDelTyped('');
                setSendRefused(null);
                setPartly(null);
                deleteDialog.clear();
                outcome.clear();
                removal.reload();
                setDelOpen(true);
              }}
            >
              delete
            </Button>
            {delOpen && (
              <Modal
                open
                onClose={closeDelete}
                title={
                  <>
                    delete <KeepCase>{item.title}</KeepCase>
                  </>
                }
                footer={
                  partly ? (
                    <Button size="sm" onClick={closeDelete}>
                      {REMOVAL_WORDS.close}
                    </Button>
                  ) : (
                    <>
                      <Button variant="ghost" size="sm" onClick={closeDelete}>
                        cancel
                      </Button>
                      {delFromDisk ? (
                        <Button
                          size="sm"
                          variant="danger"
                          className="kat__btn-destroy"
                          loading={deleteDialog.busy}
                          disabled={delWaits || !confirmsTitle(delTyped, item.title)}
                          onClick={submitDelete}
                        >
                          <Trash2 size={13} /> {delLabel}
                        </Button>
                      ) : (
                        <Button size="sm" variant="danger" loading={deleteDialog.busy} disabled={delWaits} onClick={submitDelete}>
                          <Trash2 size={13} /> {delLabel}
                        </Button>
                      )}
                    </>
                  )
                }
              >
                <div className="kat__form" ref={delBody}>
                  {partly ? (
                    <RemovalResult asked={partly.asked} result={partly.result} holder={partlyShown} />
                  ) : (
                    <>
                      <RemovalBody
                        type={item.type}
                        preview={removal.preview}
                        asked={delAsked}
                        before={sendRefused?.before ?? null}
                        busy={deleteDialog.busy}
                        paths={item.assets.filter((a) => a.kind !== 'packaged').map((a) => oneText(placeOf(a.path, a.storage, a.storagePath)))}
                        onTick={(what, on) => {
                          (what === 'files' ? setDelFiles : setDelPackages)(on);
                          // another choice is not the send that found the catalog busy
                          setSendRefused((r) => r && { ...r, code: null });
                        }}
                        onRetry={removal.reload}
                      />
                      {delFromDisk && (
                        // the label keeps the title's case: it is what must be typed
                        <div className="kat__confirm">
                          <Field label={`type “${item.title}” to delete it and its files`}>
                            <Input value={delTyped} autoComplete="off" disabled={deleteDialog.busy} onChange={(e) => setDelTyped(e.target.value)} />
                          </Field>
                        </div>
                      )}
                      {deleteDialog.banner}
                    </>
                  )}
                </div>
              </Modal>
            )}
            <Button
              size="sm"
              leading={<Package size={14} />}
              loading={busy === 'package'}
              onClick={() => run('package', couldnt('package', THE_TITLE), `mutation($id:ID!){ packageItem(id:$id){ status message alreadyActive episodesEnqueued } }`, (d) =>
                packageAnswer(d.packageItem as { alreadyActive?: boolean; message?: string }),
              )}
            >
              package
            </Button>
            {canReencode(item.type) && (
              <Button
                size="sm"
                variant="default"
                leading={<FileVideo size={14} />}
                onClick={() => {
                  reencodeDialog.clear();
                  outcome.clear();
                  setReOpen(true);
                }}
              >
                re-encode
              </Button>
            )}
            {reOpen && (
              <Modal
                open
                onClose={() => setReOpen(false)}
                title="re-encode"
                footer={
                  <>
                    <Button variant="ghost" size="sm" onClick={() => setReOpen(false)}>
                      cancel
                    </Button>
                    <Button size="sm" leading={<FileVideo size={13} />} loading={reencodeDialog.busy} onClick={() => void submitReencode()}>
                      re-encode{item.type === 'series' ? ' episodes' : ''}
                    </Button>
                  </>
                }
              >
                <div className="kat__form">
                  <Facts items={reencodeDialogFacts(item.type, item.title)} aria-label="re-encode" />
                  {reencodeDialog.banner}
                </div>
              </Modal>
            )}
            <Button
              size="sm"
              variant="default"
              leading={<CheckCircle2 size={14} />}
              loading={busy === 'validate'}
              onClick={() => run('validate', couldnt('validate', THE_TITLE), `mutation($id:ID!){ validateItem(id:$id){ code message findings{code message} } }`, (d) =>
                validateAnswer(d.validateItem as { code: string; message: string; findings?: { code: string; message: string }[] }),
              )}
            >
              validate
            </Button>
          </div>
          {outcome.banner}
        </div>
      </div>

      <Divider />
      {isSeries && (
        <>
          <SeriesSeasons
            seriesId={item.id}
            named={params.get('season')}
            from={onward}
            total={item.episodeCount ?? null}
            absent={item.episodeList?.absent ?? NO_ABSENT}
            unlisted={item.episodeList?.unlisted ?? NO_UNLISTED}
            returning={returning}
            atTop={!!deleted}
            onStand={seasonsStand}
          />
          <div className="kat__series-own" ref={tabsBox}>
            <Heading level={2}>{SW.series}</Heading>
          </div>
        </>
      )}
      {/* the tabs scroll sideways where they don't fit, as the console's do */}
      <div className="kat__tabs">
        <Tabs items={TABS} value={tab} onChange={setTab} />
      </div>

      <div className="kat__facet">
        {tab === 'overview' && matchesByHand && !isEpisode && (
          <MatchBanner match={matching.data?.item?.match ?? null} onMatch={openMatch} onDescribe={sourced ? openDescribe : null} />
        )}
        {tab === 'overview' && <Overview item={item} move={move} />}
        {move.dialog}
        {tab === 'steps' && <StepTimeline itemId={item.id} />}
        {tab === 'assets' && <FilesTable itemId={item.id} assets={item.assets} />}
        {tab === 'tracks' && hasTracks(item.type) && <TrackLanguages itemId={item.id} page={outcome.sink} />}
        {tab === 'media' && <SegmentsTab segments={item.segments} />}
        {tab === 'chapters' && <ChaptersTab chapters={item.chapters} />}
        {tab === 'trailers' && <TrailersTab trailers={item.trailerLinks} />}
        {tab === 'cast' && <CastTab people={item.people} from={{ id: item.id, title: item.title }} onward={onward} />}
        {tab === 'diagnostics' && <DiagnosticsTab item={item} />}
      </div>
    </div>
  );
}

// The match of a movie or a series that wants a hand: not matched, with both
// ways to put it right; described by hand, which match by hand still matches.
function MatchBanner({ match, onMatch, onDescribe }: { match: TitleMatch | null; onMatch: () => void; onDescribe: (() => void) | null }) {
  if (match !== 'NOT_MATCHED' && match !== 'BY_HAND') return null;
  const unmatched = match === 'NOT_MATCHED';
  return (
    <Banner
      className="kat__match-banner"
      state={unmatched ? 'warning' : 'information'}
      actions={
        <>
          <Button variant="ghost" size="sm" onClick={onMatch}>
            {MATCH_WORDS.matchByHand}
          </Button>
          {unmatched && onDescribe && (
            <Button variant="ghost" size="sm" onClick={onDescribe}>
              {MATCH_WORDS.describeByHand}
            </Button>
          )}
        </>
      }
    >
      {unmatched ? MATCH_WORDS.unmatched : MATCH_WORDS.byHand}
    </Banner>
  );
}

// What the overview says of a title, each a name and its value; a dash where
// there is none. The steps done are a fact of their own, not part of the
// status.
function overviewFacts(item: Item, storage?: ReactNode): Fact[] {
  const steps = item.overallStatus?.overallStatus ? item.overallStatus : null;
  return [
    // the storage it is kept on, only while there is more than one
    ...(storage ? [{ name: STORAGE_WORDS.storage, value: storage }] : []),
    // a title with sources has these in the table of its fields
    ...(item.fieldSources ? [] : [{ name: 'description', value: item.description || null }]),
    { name: 'runtime', value: item.runtimeMin != null ? `${fmtCount(item.runtimeMin)} min` : null },
    ...(steps ? [{ name: 'steps done', value: `${fmtCount(steps.doneCount ?? 0)} of ${fmtCount(steps.totalSteps ?? 0)}` }] : []),
    ...(item.fieldSources
      ? []
      : [
          ...(item.type === 'series' ? [] : [{ name: 'genres', value: item.genres.length ? item.genres.map((g) => g.name).join(', ') : null }]),
          { name: 'tags', value: item.tags.length ? item.tags.join(', ') : null },
        ]),
    {
      name: 'external ids',
      value: item.externalIds.length ? <span className="kat__mono">{item.externalIds.map((x) => `${x.source}:${x.externalId}`).join('  ')}</span> : null,
    },
  ];
}

function Overview({ item, move }: { item: Item; move: TitleMove }) {
  // The storage the title is kept on, under the fields: asked apart from the
  // title, and only the movies, series and episodes have one. It is null while
  // the catalog has one storage; a katalog-manager that knows none refuses the
  // question: either way there is nothing to say.
  // Read again once a move is over.
  const { data } = useQuery<{ item: { storage: string | null } | null }>(ITEM_STORAGE_Q, { id: item.id }, [item.id, move.over]);
  const storage = data?.item?.storage ? move.storage(data.item.storage) : null;
  return (
    <div className="kat__view">
      {item.fieldSources && <FieldsTable item={item} />}
      <Facts items={overviewFacts(item, storage)} aria-label="overview" />
    </div>
  );
}

// Each field of the title with its value and where that comes from; a dash
// where there is none.
function FieldsTable({ item }: { item: Item }) {
  const cols: DataTableColumn<(typeof FIELDS)[number]>[] = [
    { id: 'field', header: FIELD_ACTIONS.field, importance: 'high', cell: (f) => fieldName(f.key) },
    { id: 'value', header: FIELD_ACTIONS.value, importance: 'high', cell: (f) => <span className="kat__break kat__lines">{valueOf(item, f.key) || '—'}</span> },
    { id: 'source', header: FIELD_ACTIONS.source, importance: 'medium', cell: (f) => sourceWord(item.fieldSources?.[f.key]) ?? '—' },
  ];
  // a series' genres are in its head, and not said again here
  const rows = FIELDS.filter((f) => !(item.type === 'series' && f.key === 'genres'));
  return <DataTable columns={cols} rows={rows} rowKey={(f) => f.key} aria-label="fields" popinBelow={FIELDS_POPIN} dense />;
}

function SegmentsTab({ segments }: { segments: Segment[] }) {
  const cols: TableColumn<Segment>[] = [
    { key: 'kind', header: 'kind', render: (r) => <Badge tone="blue">{r.kind}</Badge> },
    { key: 'startMs', header: 'start', align: 'right', render: (r) => ms(r.startMs) },
    { key: 'endMs', header: 'end', align: 'right', render: (r) => ms(r.endMs) },
    { key: 'source', header: 'source', render: (r) => <span className="kat__mono">{r.source}</span> },
    { key: 'confidence', header: 'conf', align: 'right', render: (r) => (r.confidence != null ? r.confidence.toFixed(2) : '—') },
  ];
  return <Table columns={cols} rows={segments} rowKey={(_, i) => i} dense empty={<Nothing title={EMPTY.segments} />} />;
}

function ChaptersTab({ chapters }: { chapters: Chapter[] }) {
  const cols: TableColumn<Chapter>[] = [
    { key: 'ordinal', header: '#', align: 'right', render: (r) => r.ordinal ?? '—' },
    { key: 'title', header: 'title', render: (r) => r.title || <span className="kat__muted">—</span> },
    { key: 'startMs', header: 'start', align: 'right', render: (r) => ms(r.startMs) },
    { key: 'endMs', header: 'end', align: 'right', render: (r) => ms(r.endMs) },
  ];
  return <Table columns={cols} rows={chapters} rowKey={(_, i) => i} dense empty={<Nothing title={EMPTY.chapters} />} />;
}

function TrailersTab({ trailers }: { trailers: Trailer[] }) {
  const cols: TableColumn<Trailer>[] = [
    { key: 'title', header: 'title', render: (r) => r.title || <span className="kat__muted">—</span> },
    { key: 'site', header: 'site', render: (r) => r.site ?? '—' },
    {
      key: 'url',
      header: 'url',
      render: (r) => (
        <a href={r.url} target="_blank" rel="noreferrer">
          open
        </a>
      ),
    },
    {
      key: 'downloadedAt',
      header: 'local',
      render: (r) => (r.downloadedAt ? <Badge tone="green" dot>local</Badge> : <Badge tone="neutral">linked</Badge>),
    },
  ];
  return <Table columns={cols} rows={trailers} rowKey={(_, i) => i} dense empty={<Nothing title={EMPTY.trailers} />} />;
}

// role and name lead each row, so a row reads "director Colin Levy …"; the
// rest is what TMDB says of the credit. episodes only on a series: a film's
// credits never count any. Each name opens the person's record, which is
// told the title it came from (`from`) for its way back.
function CastTab({ people, from, onward }: { people: Credit[]; from: { id: string; title: string }; onward: ListHandOver | null }) {
  const none = <span className="kat__muted">—</span>;
  const cols: TableColumn<Credit>[] = [
    { key: 'role', header: 'role', render: (r) => <span className="kat__mono">{r.role}</span> },
    {
      key: 'person',
      header: 'name',
      render: (r) => (
        <Link to={`/person/${r.person.id}`} state={{ ...onward, from }}>
          {r.person.name}
        </Link>
      ),
    },
    { key: 'job', header: 'job', render: (r) => r.job || none },
    { key: 'character', header: 'character', render: (r) => r.character || none },
    { key: 'order', header: 'order', align: 'right', render: (r) => r.order ?? none },
  ];
  if (hasEpisodeCounts(people)) {
    cols.push({ key: 'episodeCount', header: 'episodes', align: 'right', render: (r) => <NumberCell value={r.episodeCount} /> });
  }
  return <Table columns={cols} rows={people} rowKey={(r) => r.id} dense empty={<Nothing title={EMPTY.cast} />} />;
}

function DiagnosticsTab({ item }: { item: Item }) {
  const d = item.diagnostics;
  if (!d) return <Nothing title={EMPTY.diagnostics} />;
  const source = d.sourcePath ? placeOf(d.sourcePath, d.sourceStorage, d.sourceStoragePath) : null;
  return (
    <Facts
      aria-label="diagnostics"
      items={[
        { name: FW.sourceStorage, value: source?.storage ?? null },
        { name: FW.sourcePath, value: source ? <span className="kat__mono kat__muted kat__break"><PathText path={source.path} /></span> : null },
        { name: 'source size', value: d.sourceSize != null ? `${Math.round(d.sourceSize / 1048576)} mb` : null },
        { name: 'notes', value: d.notes || null },
      ]}
    />
  );
}
