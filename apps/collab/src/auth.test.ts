import type { onAuthenticatePayload } from '@hocuspocus/server';
import { describe, expect, it } from 'vitest';
import { createSocketAuth } from './auth.ts';
import { signTicket } from './auth/ticket.ts';

const SECRET = 'a-secret-nobody-else-has';

/** Only the four fields the hook reads; Hocuspocus supplies the rest. */
function connect(documentName: string, token: string) {
  const connectionConfig = { readOnly: false, isAuthenticated: false };
  return {
    connectionConfig,
    payload: { documentName, token, connectionConfig } as unknown as onAuthenticatePayload,
  };
}

describe('who may open a socket', () => {
  const authenticate = createSocketAuth({ secret: SECRET, roomToken: 'shared-room-secret' });

  it('lets an editor into their own deck, writable', async () => {
    const token = signTicket(SECRET, {
      deckId: 'deck-1',
      userId: 'ada',
      name: 'Ada',
      role: 'editor',
      exp: Date.now() + 60_000,
    });
    const { payload, connectionConfig } = connect('deck:deck-1', token);

    await expect(authenticate(payload)).resolves.toMatchObject({ user: { id: 'ada' } });
    expect(connectionConfig.readOnly).toBe(false);
  });

  /**
   * The half of read-only that a determined viewer cannot get around: whatever
   * their browser does, Hocuspocus discards updates from this connection.
   */
  it('marks a viewer read-only', async () => {
    const token = signTicket(SECRET, {
      deckId: 'deck-1',
      userId: 'bo',
      name: 'Bo',
      role: 'viewer',
      exp: Date.now() + 60_000,
    });
    const { payload, connectionConfig } = connect('deck:deck-1', token);

    await authenticate(payload);
    expect(connectionConfig.readOnly).toBe(true);
  });

  it('refuses a deck with no ticket, and a ticket for another deck', async () => {
    const token = signTicket(SECRET, {
      deckId: 'deck-1',
      userId: 'ada',
      name: 'Ada',
      role: 'owner',
      exp: Date.now() + 60_000,
    });

    await expect(authenticate(connect('deck:deck-1', '').payload)).rejects.toThrow(/not authorised/);
    await expect(authenticate(connect('deck:deck-2', token).payload)).rejects.toThrow(/not authorised/);
  });

  /**
   * Ad-hoc rooms are the local-first, account-free path — `#/edit?collab=demo`
   * — and they keep the rule they had before accounts existed.
   */
  it('gates an ad-hoc room on the shared token instead', async () => {
    await expect(authenticate(connect('scratch', 'shared-room-secret').payload)).resolves.toMatchObject({
      user: null,
    });
    await expect(authenticate(connect('scratch', 'wrong').payload)).rejects.toThrow(/not authorised/);
  });

  it('leaves ad-hoc rooms open when no shared token is set, but never owned decks', async () => {
    const open = createSocketAuth({ secret: SECRET, roomToken: undefined });

    await expect(open(connect('scratch', '').payload)).resolves.toMatchObject({ user: null });
    await expect(open(connect('deck:deck-1', '').payload)).rejects.toThrow(/not authorised/);
  });

  it('has no owned decks at all without a secret to sign with', async () => {
    const accountless = createSocketAuth({ secret: undefined, roomToken: undefined });

    await expect(accountless(connect('scratch', '').payload)).resolves.toMatchObject({ user: null });
    await expect(accountless(connect('deck:deck-1', 'anything').payload)).rejects.toThrow(/no accounts/);
  });
});
