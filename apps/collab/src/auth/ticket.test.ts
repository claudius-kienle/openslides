import { describe, expect, it } from 'vitest';
import { signTicket, verifyTicket, type Ticket } from './ticket.ts';

const SECRET = 'a-secret-nobody-else-has';

function ticket(patch: Partial<Ticket> = {}): Ticket {
  return {
    deckId: 'deck-1',
    userId: 'user-1',
    name: 'Ada',
    role: 'editor',
    exp: Date.now() + 60_000,
    ...patch,
  };
}

describe('socket tickets', () => {
  it('round-trips a ticket for the deck it was issued for', () => {
    const token = signTicket(SECRET, ticket());
    expect(verifyTicket(SECRET, token, { deckId: 'deck-1' })).toMatchObject({
      userId: 'user-1',
      role: 'editor',
    });
  });

  /** The whole point of putting the deck inside the signature. */
  it('refuses a valid ticket presented for another deck', () => {
    const token = signTicket(SECRET, ticket());
    expect(verifyTicket(SECRET, token, { deckId: 'deck-2' })).toBeUndefined();
  });

  it('refuses an expired ticket', () => {
    const token = signTicket(SECRET, ticket({ exp: Date.now() - 1 }));
    expect(verifyTicket(SECRET, token, { deckId: 'deck-1' })).toBeUndefined();
  });

  it('refuses a ticket signed with a different secret', () => {
    const token = signTicket('some-other-secret', ticket());
    expect(verifyTicket(SECRET, token, { deckId: 'deck-1' })).toBeUndefined();
  });

  /**
   * Editing the payload is the attack this is actually defending against: a
   * viewer promoting themselves by changing one word in a base64 string.
   */
  it('refuses a payload edited to claim a better role', () => {
    const token = signTicket(SECRET, ticket({ role: 'viewer' }));
    const [payload, signature] = token.split('.');
    const decoded = JSON.parse(Buffer.from(payload as string, 'base64url').toString('utf8')) as Ticket;
    const forged = Buffer.from(JSON.stringify({ ...decoded, role: 'owner' })).toString('base64url');

    expect(verifyTicket(SECRET, `${forged}.${signature}`, { deckId: 'deck-1' })).toBeUndefined();
  });

  it('refuses malformed tokens rather than throwing', () => {
    for (const token of ['', 'nonsense', 'a.b.c', '.', 'no-dot-at-all']) {
      expect(verifyTicket(SECRET, token, { deckId: 'deck-1' })).toBeUndefined();
    }
  });
});
