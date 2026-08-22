import { magicLinkClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

/**
 * The account, in the browser.
 *
 * The API is same-origin — Vite proxies `/api` in development, a reverse proxy
 * does it in production — so the session cookie is first-party and there is no
 * token for this file to hold. `useSession` is a subscription: everything that
 * needs to know whether someone is signed in reads it, rather than the app
 * threading a user object through its routes.
 */
export const authClient = createAuthClient({
  basePath: '/api/auth',
  plugins: [magicLinkClient()],
});

export const { useSession, signOut } = authClient;

export type Account = NonNullable<ReturnType<typeof useSession>['data']>['user'];

/**
 * Requests a sign-in link. `callbackURL` has to be absolute: a relative path
 * beginning with `/#` is rejected as malformed, and the hash is where this
 * application keeps its routes.
 */
export async function sendSignInLink(email: string, next = '/#/decks'): Promise<void> {
  const { error } = await authClient.signIn.magicLink({
    email: email.trim(),
    callbackURL: `${window.location.origin}${next}`,
  });
  if (error) throw new Error(error.message ?? 'could not send the link');
}
