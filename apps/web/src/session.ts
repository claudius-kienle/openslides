import { useEffect } from 'react';
import { useSession } from './auth-client.ts';

/**
 * Routing that depends on who you are.
 *
 * Every route that touches a deck needs a session, and every one of them wants
 * the same behaviour when there is not one: send the visitor to sign in, and
 * bring them back to where they were trying to go. That second half is the part
 * usually left out, and it is the difference between following a link to a deck
 * somebody shared with you and arriving at an empty library wondering what
 * happened to it.
 */
export const SIGN_IN_ROUTE = '#/signin';

/** Where sign-in should return to, carried through the mail as `callbackURL`. */
export function nextAfterSignIn(): string {
  const next = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('next');
  return next && next.startsWith('#/') ? next : '#/decks';
}

export function goToSignIn(): void {
  const here = window.location.hash;
  const next = here.startsWith('#/') && !here.startsWith(SIGN_IN_ROUTE) ? here : '';
  window.location.hash = next ? `${SIGN_IN_ROUTE}?next=${encodeURIComponent(next)}` : SIGN_IN_ROUTE;
}

export interface RequiredSession {
  user: { id: string; name?: string | null; email: string } | null;
  /** Still asking the server. Routes render nothing rather than flashing. */
  pending: boolean;
}

export function useRequiredSession(): RequiredSession {
  const { data, isPending } = useSession();

  useEffect(() => {
    if (!isPending && !data) goToSignIn();
  }, [isPending, data]);

  return { user: data?.user ?? null, pending: isPending };
}
