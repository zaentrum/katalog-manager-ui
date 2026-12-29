// What a dialog asked for what was chosen, and didn't get: katalog-manager's
// refusal as it says it, or any other failure by its cause with try again.
import { Banner } from '@nalet/design-system';
import { codeOf } from '../lib/errors';
import { ReadFailed } from './States';
import { saidByServer } from './storages';

export function AskFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const said = error instanceof Error ? error.message : String(error);
  if (saidByServer(codeOf(error))) return <Banner state="error">{said}</Banner>;
  return <ReadFailed action="load" what="the storages" error={said} onRetry={onRetry} />;
}
