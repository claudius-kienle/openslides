import type { onAuthenticatePayload } from '@hocuspocus/server';

/**
 * Authentication, in the shape round 4 will replace.
 *
 * There are no accounts yet, so a deck is protected by a single shared token
 * from the environment: enough to keep a deployed server from being an open
 * write endpoint, and nowhere near enough to be called authorisation. It is one
 * function with one hook so that when Better Auth and workspace membership land,
 * the change is *here* — look up the session, check membership of the deck named
 * by `documentName`, and return the user — and not spread through the server.
 *
 * With no token configured the server is open. That is the right default for
 * `pnpm dev` on a laptop and the wrong one anywhere else, so it says so loudly
 * on startup rather than failing quietly in production.
 */
export interface AuthOptions {
  /** Shared secret every client must present. Undefined leaves the server open. */
  token: string | undefined;
}

export function createAuth({ token }: AuthOptions) {
  return async ({ token: presented, documentName }: onAuthenticatePayload) => {
    if (token && presented !== token) {
      // Hocuspocus turns a throw into a refused connection; the client sees an
      // authentication failure and stops retrying.
      throw new Error(`not authorised for ${documentName}`);
    }

    // Round 4 returns the real user here, and presence stops being anonymous.
    return { user: null };
  };
}

export function warnIfOpen(token: string | undefined): void {
  if (token) return;
  console.warn(
    '[collab] COLLAB_TOKEN is unset — every client may read and write every deck.\n' +
      '[collab] Fine for local development. Set it before this is reachable by anyone else.',
  );
}
