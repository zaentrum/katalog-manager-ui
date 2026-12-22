import { useCallback, useRef } from 'react';
import { useAuth } from 'react-oidc-context';
import { dispositionName } from '../katalog/compliance';
import { reaching } from './errors';

// useDownload fetches a file katalog-manager serves behind its auth and
// saves it under the name katalog-manager gives it, else fallback: a link
// can't send the Authorization header, so the bytes are fetched like every
// other API call and handed to the browser as a blob.
export function useDownload() {
  const auth = useAuth();
  // read the token at fetch time: a silent renew must not change the function
  const token = useRef(auth.user?.access_token);
  token.current = auth.user?.access_token;
  return useCallback(async (url: string, fallback: string) => {
    const bearer = token.current;
    const res = await reaching(fetch(url, { headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} }));
    if (!res.ok) throw new Error(`katalog-manager ${res.status}`);
    const href = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = href;
    a.download = dispositionName(res.headers.get('Content-Disposition')) ?? fallback;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // once the browser has taken the file
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
  }, []);
}
