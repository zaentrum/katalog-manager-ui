// The text of a request's GraphQL errors, as the console shows it: no React,
// so `npm test` runs it under node as it is.

/** What an error's message starts with where the `fetch` call itself rejected
 *  (a TypeError): the request got no answer, whatever the browser called it.
 *  The message travels as text through the console, so the mark is in it;
 *  reasonOf reads it and shows the browser's own words under details. */
export const NO_ANSWER = 'no answer: ';

/** reaching is the one place a failed request is marked as having no answer:
 *  wrap the promise `fetch` returns, and only it. A TypeError rejected by the
 *  call is the network's, whatever its message; one raised later (reading the
 *  answer) or in the console's own code is not marked. */
export async function reaching<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (e) {
    if (e instanceof TypeError) throw new Error(NO_ANSWER + e.message);
    throw e;
  }
}

/** The code katalog-manager gives a refusal (a GraphQL error's
 *  extensions.code), of the first error of a failed request that has one;
 *  null for any other failure. */
export function codeOf(e: unknown): string | null {
  const errors = (e as { errors?: unknown } | null | undefined)?.errors;
  if (!Array.isArray(errors)) return null;
  for (const one of errors) {
    const code = (one as { extensions?: { code?: unknown } } | null)?.extensions?.code;
    if (typeof code === 'string') return code;
  }
  return null;
}

/** How many of a request's messages the console shows. */
export const SHOWN_ERRORS = 3;

/** errorText is the text of the messages of a request's GraphQL errors: each
 *  message once, in the order they came, the first SHOWN_ERRORS of them, and
 *  how many more there are ("…; and 4 more"). A field that failed for every
 *  item of a page answers one error an item, each with the same message. */
export function errorText(messages: readonly string[]): string {
  const unique = [...new Set(messages)];
  const shown = unique.slice(0, SHOWN_ERRORS).join('; ');
  const more = unique.length - SHOWN_ERRORS;
  return more > 0 ? `${shown}; and ${more} more` : shown;
}
