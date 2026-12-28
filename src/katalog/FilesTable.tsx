import { Fragment, useCallback, useState, type ReactNode } from 'react';
import { Badge, Button, DataTable } from '@nalet/design-system';
import type { DataTableColumn } from '@nalet/design-system';
import { useNarrow } from '../lib/useNarrow';
import { useQuery } from '../lib/useQuery';
import { Nothing, ReadFailed } from './States';
import { PathText } from './PathText';
import { EMPTY, FILE_WORDS as FW } from './words';
import { ASSETS_ONE_FILE_FROM, ASSETS_POPIN, ONE_FILE_POPIN } from './tables';
import { sizeText } from './compliance';
import { fileKind, placeOf } from './files';
import {
  CONTENTS_Q,
  audioLine,
  fileFolder,
  filesChanged,
  noContents,
  seen,
  subtitleLine,
  videoValues,
  type FileContents,
  type TrackLine,
} from './contents';

export interface Asset {
  id?: string;
  path: string;
  kind: string | null;
  codec: string | null;
  resolution: string | null;
  sizeBytes?: number | null;
  sizeMB: number | null;
  audioCodec: string | null;
  audioChannels: number | null;
  storage?: string | null;
  storagePath?: string | null;
}

/** The size in bytes: a katalog-manager that says sizeMB alone says it in
 *  units of 1,048,576. */
function bytesOf(r: Asset): number | null {
  return r.sizeBytes ?? (r.sizeMB == null ? null : r.sizeMB * 1048576);
}

/** Values written one after another, "SDR · copied": each stays whole, and the
 *  text breaks only after a dot. */
function Values({ values }: { values: string[] }) {
  return (
    <>
      {values.map((v, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className="kat__nowrap">{i < values.length - 1 ? `${v} ·` : v}</span>
        </Fragment>
      ))}
    </>
  );
}

/** Several tracks one under another, four seen, then "+8" that opens the
 *  rest. The button stays behind the open list, as "−8", and folds it. */
function Lines({ lines, label }: { lines: (TrackLine & { added?: boolean })[]; label: string }) {
  const [open, setOpen] = useState(false);
  if (lines.length === 0) return <span className="kat__muted">{FW.none}</span>;
  const { shown, more } = seen(lines, open);
  const turn = `${open ? '−' : '+'}${more}`;
  return (
    <span className="kat__tracks">
      {shown.map((l, i) => (
        <span key={i}>
          <span className="kat__nowrap">{l.language}</span>
          {(l.rest || l.added) && (
            <>
              {' '}
              <span className="kat__nowrap">
                {l.rest}
                {l.rest && l.added && ' '}
                {l.added && <Badge tone="blue">{FW.added}</Badge>}
              </span>
            </>
          )}
        </span>
      ))}
      {more > 0 && (
        <span>
          <Button variant="ghost" size="sm" aria-label={`${label} ${turn}`} aria-expanded={open} onClick={() => setOpen(!open)}>
            {turn}
          </Button>
        </span>
      )}
    </span>
  );
}

// FilesTable is the table files on disk: what each of the title's files is,
// where it lies and what is in it. What is in a file is asked once the tab is
// open, so the page opens without it, and again when the title's files change.
export function FilesTable({ itemId, assets }: { itemId: string; assets: Asset[] }) {
  const { data, loading, error, refetch } = useQuery<{ item: { assets: FileContents[] } | null }>(CONTENTS_Q, { id: itemId }, [itemId, filesChanged(assets)]);
  // a katalog-manager older than the contents: what its catalog keeps of a file
  const older = noContents(error);
  const byId = new Map((data?.item?.assets ?? []).map((a) => [a.id, a]));
  const none = <span className="kat__muted">—</span>;
  const waiting = <span className="kat__muted">…</span>;
  // what stood there stays while it is read again; a new file waits
  const of = (r: Asset, say: (c: FileContents) => ReactNode | null): ReactNode => {
    const c = r.id ? byId.get(r.id) : undefined;
    if (!c && (loading || (!data && !error))) return waiting;
    return (c && say(c)) ?? none;
  };

  // the form the box's width allows (tables.ts): every column; kind and storage
  // above the path in one column; what is in a file under its row
  const [wideBox, cramped] = useNarrow((ASSETS_POPIN.low + 0.5) / 16);
  const [foldBox, folds] = useNarrow(ASSETS_ONE_FILE_FROM / 16);
  // the box measured is the table's own, as for the pop-in: the data table
  // inside, whose border takes from what is around it
  const box = useCallback(
    (around: HTMLElement | null) => {
      const table = (around?.firstElementChild ?? null) as HTMLElement | null;
      wideBox(table);
      foldBox(table);
    },
    [wideBox, foldBox],
  );
  const oneFile = cramped && !folds;

  const kind = (r: Asset) => <span className="kat__nowrap">{fileKind(r.kind)}</span>;
  const storage = (r: Asset) => placeOf(r.path, r.storage, r.storagePath).storage ?? '—';
  const path = (r: Asset) => <span className="kat__mono kat__muted kat__break kat__path"><PathText path={fileFolder(r.kind, placeOf(r.path, r.storage, r.storagePath).path)} /></span>;
  const where: DataTableColumn<Asset>[] = oneFile
    ? [
        {
          id: 'file',
          header: FW.file,
          importance: 'high',
          cell: (r) => (
            <span className="kat__file">
              {kind(r)}
              <span>{storage(r)}</span>
              {path(r)}
            </span>
          ),
        },
      ]
    : [
        { id: 'kind', header: FW.kind, importance: 'high', cell: kind },
        // under the kind on a phone, where a path has the table's width
        { id: 'storage', header: FW.storage, importance: 'medium', cell: storage },
        { id: 'path', header: FW.path, importance: 'medium', cell: path },
      ];
  const cols: DataTableColumn<Asset>[] = [
    ...where,
    {
      id: 'video',
      header: FW.video,
      importance: 'low',
      cell: (r) => {
        if (!older) return of(r, (c) => (c.video ? <Values values={videoValues(c.video)} /> : null));
        const kept = [r.codec, r.resolution].filter((x): x is string => !!x);
        return kept.length > 0 ? <Values values={kept} /> : none;
      },
    },
    {
      id: 'audio',
      header: FW.audio,
      importance: 'low',
      cell: (r) =>
        older
          ? r.audioCodec ? <span className="kat__nowrap">{`${r.audioCodec} ${r.audioChannels ?? ''}ch`}</span> : none
          : of(r, (c) => (c.audio ? <Lines label={FW.audio} lines={c.audio.map(audioLine)} /> : null)),
    },
    {
      id: 'subtitles',
      header: FW.subtitles,
      importance: 'low',
      cell: (r) =>
        older
          ? none
          : of(r, (c) =>
              c.subtitles ? <Lines label={FW.subtitles} lines={c.subtitles.map((s) => ({ ...subtitleLine(s), added: s.from === 'added' }))} /> : null,
            ),
    },
    { id: 'size', header: FW.size, align: 'right', importance: 'low', cell: (r) => <span className="kat__nowrap">{sizeText(bytesOf(r))}</span> },
    {
      id: 'checked',
      header: FW.checked,
      importance: 'low',
      cell: (r) =>
        older
          ? none
          : of(r, (c) => (c.checked ? <Values values={c.checked.split(' · ')} /> : null)),
    },
  ];
  return (
    <>
      <div ref={box}>
        <DataTable
          columns={cols}
          rows={assets}
          rowKey={(r) => r.id ?? r.path}
          aria-label="assets"
          popinBelow={oneFile ? ONE_FILE_POPIN : ASSETS_POPIN}
          dense
          empty={<Nothing title={EMPTY.assets} />}
        />
      </div>
      {error && !older && <ReadFailed what="the files" error={error} onRetry={refetch} />}
    </>
  );
}
