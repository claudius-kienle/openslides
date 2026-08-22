import type { onAuthenticatePayload } from '@hocuspocus/server';
import { verifyTicket } from './auth/ticket.ts';
import { deckIdFrom } from './decks.ts';

/**
 * Who may open a socket, and with what rights.
 *
 * There are two kinds of room, and they are governed differently on purpose:
 *
 * - **`deck:<id>` — a deck that belongs to an account.** A ticket from the HTTP
 *   API is required, it is bound to that one deck, and the role it carries
 *   decides whether the connection may write at all. `readOnly` here is not
 *   decoration: Hocuspocus discards updates from such a connection, so a viewer
 *   cannot change the document however they reach it.
 * - **Any other name — an ad-hoc room**, which is what `#/edit?collab=demo` and
 *   the local-first path use. These have no owner and no guest list, so they
 *   keep the rule they have always had: open, or gated by a shared
 *   `COLLAB_TOKEN`.
 *
 * The split is what lets a laptop keep working with no accounts at all while a
 * deployed server can still refuse a stranger.
 */
export interface AuthOptions {
  /** Signs tickets. Without it this server has no accounts and no owned decks. */
  secret: string | undefined;
  /** Shared secret for ad-hoc rooms. Undefined leaves that space open. */
  roomToken: string | undefined;
}

export function createSocketAuth({ secret, roomToken }: AuthOptions) {
  return async ({ token: presented, documentName, connectionConfig }: onAuthenticatePayload) => {
    const deckId = deckIdFrom(documentName);

    if (deckId === undefined) {
      // Hocuspocus turns a throw into a refused connection; the client sees an
      // authentication failure and stops retrying.
      if (roomToken && presented !== roomToken) throw new Error(`not authorised for ${documentName}`);
      return { user: null };
    }

    if (!secret) throw new Error('this server has no accounts, so it has no owned decks');

    const ticket = verifyTicket(secret, presented, { deckId });
    if (!ticket) throw new Error(`not authorised for ${documentName}`);

    connectionConfig.readOnly = ticket.role === 'viewer';
    return { user: { id: ticket.userId, name: ticket.name, role: ticket.role } };
  };
}

export function warnIfOpen({ secret, roomToken }: AuthOptions): void {
  if (!secret) {
    console.warn(
      '[collab] AUTH_SECRET is unset — there are no accounts, and no deck can be owned.\n' +
        '[collab] Fine for local development. Set it before this is reachable by anyone else.',
    );
  }
  if (!roomToken) {
    console.warn(
      '[collab] COLLAB_TOKEN is unset — anyone may read and write any ad-hoc room.\n' +
        '[collab] Owned decks are unaffected: those always need a ticket.',
    );
  }
}
