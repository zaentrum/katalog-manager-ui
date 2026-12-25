import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider } from 'react-oidc-context';
import { BrowserRouter } from 'react-router-dom';
import './fonts.css';
import '@nalet/design-system/styles.css';
import { App } from './App';
import { CantSignIn } from './CantSignIn';
import { initAuth } from './auth/oidc';
import { BASE_NOSLASH } from './lib/basepath';
import { provideSha256, signInRefused } from './lib/plainHttp';

// Plain http at a home address offers no crypto.subtle: the SHA-256 of the
// sign-in's check value, given before the sign-in library runs
// (lib/plainHttp.ts).
provideSha256();

const root = createRoot(document.getElementById('root')!);

// At plain http and no home address nothing starts, the sign-in first of all.
if (signInRefused(window.location)) {
  root.render(
    <StrictMode>
      <CantSignIn />
    </StrictMode>,
  );
} else {
  // resolve the issuer from /api/config (self-host discovery) before mounting
  // the AuthProvider, then base the router at the runtime mount path
  // (/katalog).
  void initAuth().then((oidcConfig) => {
    root.render(
      <StrictMode>
        <AuthProvider {...oidcConfig}>
          <BrowserRouter basename={BASE_NOSLASH || undefined}>
            <App />
          </BrowserRouter>
        </AuthProvider>
      </StrictMode>,
    );
  });
}
