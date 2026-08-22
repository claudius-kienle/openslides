import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The token a browser presents when it opens the WebSocket.
 *
 * It is not the session cookie. The socket may be served from a different
 * origin than the application, cookies are not reliably sent on cross-origin
 * handshakes, and a signature check keeps a database lookup off the connect
 * path. So the HTTP API — which *does* have the session — mints a short-lived
 * statement of what this person may do with one deck, and the socket verifies
 * the signature and nothing else.
 *
 * Binding the deck into the payload is the load-bearing part: without it a
 * ticket for a deck you own would open every other deck on the server.
 */
export type DeckRole = 'owner' | 'editor' | 'viewer';

export interface Ticket {
  deckId: string;
  userId: string;
  name: string;
  role: DeckRole;
  /** Unix milliseconds. */
  exp: number;
}

/** Long enough to open a document, far too short to be worth passing around. */
export const TICKET_TTL_MS = 60_000;

export function signTicket(secret: string, ticket: Ticket): string {
  const payload = base64url(JSON.stringify(ticket));
  return `${payload}.${signature(secret, payload)}`;
}

/**
 * Returns the ticket only if the signature holds, it has not expired, and it
 * was issued for the deck being opened. Anything else is `undefined` — callers
 * get no detail to distinguish "expired" from "forged", because the client has
 * no use for the difference and an attacker does.
 */
export function verifyTicket(
  secret: string,
  token: string,
  expected: { deckId: string; now?: number },
): Ticket | undefined {
  const [payload, presented] = token.split('.');
  if (!payload || !presented) return undefined;
  if (!matches(signature(secret, payload), presented)) return undefined;

  let ticket: Ticket;
  try {
    ticket = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Ticket;
  } catch {
    return undefined;
  }

  if (ticket.deckId !== expected.deckId) return undefined;
  if (!(ticket.exp > (expected.now ?? Date.now()))) return undefined;
  return ticket;
}

function signature(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function base64url(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

/** Constant time, and safe when the two are different lengths. */
function matches(expected: string, presented: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(presented);
  return a.length === b.length && timingSafeEqual(a, b);
}
