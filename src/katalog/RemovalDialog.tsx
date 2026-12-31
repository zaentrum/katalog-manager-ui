import { useCallback, useEffect, useId, useState, type ReactNode, type Ref } from 'react';
import { Banner, Button, Checkbox, Facts, Spinner, Status, Text } from '@nalet/design-system';
import { RefreshCw } from 'lucide-react';
import { useGql } from '../lib/gql';
import { read } from '../lib/read';
import type { DeleteFiles, DeleteResult } from './deletion';
import { PathText } from './PathText';
import { withoutPaths } from './wrong';
import { SEND_LIMIT_MS, causeFacts, limited } from './outcome';
import {
  PREVIEW_QUERY,
  keptCount,
  notPreviewedHere,
  onlyCopyStatus,
  regenerable,
  removalFacts,
  resultFacts,
  type Preview,
  type RemovalFact,
  type RemovalPreview,
} from './removal';
import { FAILURE_FACTS, REASONS, REMOVAL_WORDS as W, couldnt } from './words';

// What the delete dialog of a title says, from katalog-manager's
// removalPreview: what goes and what stays, and after a removal done in part
// what went.

// REREAD_LIMIT_MS is how long the read before a delete may wait: less than
// the send it is part of, so that nothing is sent once the send was given up.
const REREAD_LIMIT_MS = SEND_LIMIT_MS / 2;

// useRemovalPreview reads what removing the title would take, when its dialog
// opens and again on reload. A read that gets no answer in time failed.
// reread reads it for a send: what is shown is replaced by the answer alone.
export function useRemovalPreview(id: string, open: boolean): { preview: Preview; reload: () => void; reread: () => Promise<RemovalPreview> } {
  const gql = useGql();
  const [preview, setPreview] = useState<Preview>({ state: 'loading' });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!open) return;
    return read(() => limited(() => gql<{ removalPreview: RemovalPreview }>(PREVIEW_QUERY, { id })), {
      start: () => setPreview({ state: 'loading' }),
      data: (d) => setPreview({ state: 'ready', preview: d.removalPreview }),
      error: (error) => setPreview({ state: notPreviewedHere(error) ? 'old' : 'failed', error }),
      done: () => {},
    });
    // gql changes with the token: the numbers on screen stay
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, open, nonce]);
  // what was read before is not shown again meanwhile
  const reload = useCallback(() => {
    setPreview({ state: 'loading' });
    setNonce((n) => n + 1);
  }, []);
  const reread = async () => {
    const d = await limited(() => gql<{ removalPreview: RemovalPreview }>(PREVIEW_QUERY, { id }), REREAD_LIMIT_MS);
    setPreview({ state: 'ready', preview: d.removalPreview });
    return d.removalPreview;
  };
  return { preview, reload, reread };
}

// lines is titles or the server's lines, one a line.
const lines = (all: readonly string[]) =>
  all.map((line, i) => (
    <span key={i} className="kat__line">
      {line}
    </span>
  ));

const shown = (facts: RemovalFact[]) => facts.map((f) => ({ name: f.name, value: Array.isArray(f.value) ? <>{lines(f.value)}</> : f.value }));

interface BodyProps {
  type: string;
  preview: Preview;
  // what is taken from disk (removal.chosen)
  asked: DeleteFiles;
  // the episodes shown before a refused or stopped send
  before: number | null;
  busy: boolean;
  // the title's own files, by their paths
  paths: string[];
  // none of the server's lines that names a file or a folder is shown
  quiet?: boolean;
  onTick: (what: keyof DeleteFiles, on: boolean) => void;
  onRetry: () => void;
}

// RemovalBody is the dialog's form up to the typed title: what goes, and the
// two boxes that take files from disk. They are off until what goes is known.
export function RemovalBody({ type, preview, asked, before, busy, paths, quiet, onTick, onRetry }: BodyProps) {
  const p = preview.state === 'ready' ? preview.preview : null;
  const said = (all: readonly string[]) => (quiet ? withoutPaths(all) : all);
  const refused = p?.refused ? said([p.refused])[0] : undefined;
  const kept = p ? said(p.kept) : [];
  const only = p ? onlyCopyStatus(type, p) : null;
  const pathsId = useId();
  const details = (facts: { name: string; value: string }[], what: string): ReactNode => <Facts items={facts} aria-label={`${what}, details`} />;
  return (
    <>
      {preview.state === 'loading' && (
        <div role="status">
          <Spinner size={12} /> <Text variant="muted">{W.loading}</Text>
        </div>
      )}
      {preview.state === 'old' && (
        <Banner
          state="warning"
          details={details(
            [
              { name: FAILURE_FACTS.cause, value: REASONS.tooOld },
              { name: FAILURE_FACTS.details, value: preview.error },
            ],
            W.unknown,
          )}
        >
          {W.unknown}
        </Banner>
      )}
      {preview.state === 'failed' && (
        <Banner
          state="error"
          details={details(causeFacts(preview.error), couldnt('load', W.whatGoes))}
          actions={
            <Button variant="ghost" size="sm" leading={<RefreshCw size={14} />} onClick={onRetry}>
              {W.tryAgain}
            </Button>
          }
        >
          {couldnt('load', W.whatGoes)}
        </Banner>
      )}
      {p?.refused && (
        <Banner state="warning" details={refused}>
          {W.refused}
        </Banner>
      )}
      {preview.state !== 'loading' && <Facts items={shown(removalFacts(type, p, asked, before))} aria-label={W.whatGoes} />}
      {/* the paths stand under the box, not in its label: a press or a drag on
          a path ticks nothing, the path can be selected and copied, and it
          stays readable where the box is off */}
      <div>
        <Checkbox
          className="kat__tick"
          checked={asked.files}
          disabled={busy || !p}
          onChange={(e) => onTick('files', e.target.checked)}
          aria-describedby={paths.length > 0 ? pathsId : undefined}
          label={<Text variant="ui">{W.deleteFiles}</Text>}
        />
        {paths.length > 0 && (
          <div id={pathsId} className="kat__tick-paths">
            {paths.map((path) => (
              <span key={path} className="kat__mono kat__break kat__tick-path">
                <PathText path={path} />
              </span>
            ))}
          </div>
        )}
      </div>
      <Checkbox
        className="kat__tick"
        checked={asked.packages}
        disabled={busy || !p}
        onChange={(e) => onTick('packages', e.target.checked)}
        label={
          <>
            <Text variant="ui">{W.deletePackages}</Text>{' '}
            {only ? <Status state="warning" text={only} /> : p && regenerable(p, asked) && <Text variant="dim">{W.regenerable}</Text>}
          </>
        }
      />
      {p && (asked.files || asked.packages) && p.kept.length > 0 && (
        <Banner state="information" details={kept.length ? <>{lines(kept)}</> : undefined}>
          {`${W.keptOnDisk}: ${keptCount(p.kept)}`}
        </Banner>
      )}
    </>
  );
}

// RemovalResult is a removal done in part: what went, and what was kept or
// failed, in the server's words under details, open. It takes the focus, as
// the button that sent it is gone.
export function RemovalResult({ asked, result, holder }: { asked: DeleteFiles; result: DeleteResult; holder: Ref<HTMLDivElement> }) {
  return (
    <div ref={holder} tabIndex={-1} className="kat__form kat__banner-holder">
      <Banner state="warning" details={<>{lines(result.errors)}</>} defaultDetailsOpen>
        {W.partly}
      </Banner>
      <Facts items={shown(resultFacts(asked, result))} aria-label={W.removed} />
    </div>
  );
}
