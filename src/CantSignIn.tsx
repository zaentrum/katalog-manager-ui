import { EmptyState } from '@nalet/design-system';
import { CANT_SIGN_IN } from './lib/plainHttp';
import './shell.css';

/**
 * The whole app on a page where no sign-in may start: plain http at a host
 * that is no home address (lib/plainHttp.ts signInRefused; docs/platform,
 * home, the web apps). The design system's empty state of its error kind, at
 * its large size, and no button - nothing here would help.
 */
export function CantSignIn() {
  return (
    <main className="sh sh--center">
      <EmptyState illustration="error" size="lg" title={CANT_SIGN_IN.title} description={CANT_SIGN_IN.reason} />
    </main>
  );
}
