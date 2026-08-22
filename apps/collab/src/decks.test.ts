import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from './db.ts';
import {
  canWrite,
  claimInvites,
  createDeck,
  deckIdFrom,
  deleteDeck,
  documentNameFor,
  invitesOf,
  listDecksFor,
  membersOf,
  removeMember,
  roleFor,
  setMember,
  shareDeck,
} from './decks.ts';

/**
 * Better Auth owns the `user` table and creates it by migration, which needs a
 * whole auth instance. These tests only ever read an id, a name and an address
 * out of it, so they stand up the same three columns themselves rather than
 * booting a server to find out who someone is.
 */
function withUsers(db: DatabaseSync, users: Array<{ id: string; email: string }>): void {
  db.exec('CREATE TABLE IF NOT EXISTS "user" (id TEXT PRIMARY KEY, name TEXT, email TEXT)');
  for (const user of users) {
    db.prepare('INSERT INTO "user" (id, name, email) VALUES (?, ?, ?)').run(
      user.id,
      user.email.split('@')[0] as string,
      user.email,
    );
  }
}

let db: DatabaseSync;

beforeEach(() => {
  db = openDatabase({ file: ':memory:' });
  withUsers(db, [
    { id: 'ada', email: 'ada@example.com' },
    { id: 'bo', email: 'bo@example.com' },
  ]);
});

describe('decks', () => {
  it('makes the creator the owner', () => {
    const deck = createDeck(db, { title: 'Q3 review', ownerId: 'ada' });

    expect(roleFor(db, deck.id, 'ada')).toBe('owner');
    expect(listDecksFor(db, 'ada')).toMatchObject([{ title: 'Q3 review', role: 'owner' }]);
    // Somebody who was never invited is not "a viewer", they are nobody.
    expect(roleFor(db, deck.id, 'bo')).toBeUndefined();
    expect(listDecksFor(db, 'bo')).toEqual([]);
  });

  it('shares with an existing account immediately', () => {
    const deck = createDeck(db, { title: 'Q3 review', ownerId: 'ada' });

    expect(shareDeck(db, { deckId: deck.id, email: 'BO@example.com', role: 'viewer', invitedBy: 'ada' })).toEqual({
      kind: 'member',
      userId: 'bo',
    });
    expect(roleFor(db, deck.id, 'bo')).toBe('viewer');
    expect(invitesOf(db, deck.id)).toEqual([]);
  });

  /**
   * The flow that made magic links the right choice: you invite a colleague by
   * address without knowing, or caring, whether they have signed up yet.
   */
  it('holds an invitation for an address with no account, then hands it over', () => {
    const deck = createDeck(db, { title: 'Q3 review', ownerId: 'ada' });
    expect(shareDeck(db, { deckId: deck.id, email: 'cy@example.com', role: 'editor', invitedBy: 'ada' })).toEqual({
      kind: 'invited',
    });
    expect(invitesOf(db, deck.id)).toMatchObject([{ email: 'cy@example.com', role: 'editor' }]);

    withUsers(db, [{ id: 'cy', email: 'cy@example.com' }]);
    expect(claimInvites(db, { id: 'cy', email: 'Cy@Example.com' })).toBe(1);

    expect(roleFor(db, deck.id, 'cy')).toBe('editor');
    // Claimed, not merely copied: a second sign-in must not re-grant a
    // membership that has since been revoked.
    expect(invitesOf(db, deck.id)).toEqual([]);
    expect(claimInvites(db, { id: 'cy', email: 'cy@example.com' })).toBe(0);
  });

  it('changes a role in place', () => {
    const deck = createDeck(db, { title: 'Q3 review', ownerId: 'ada' });
    setMember(db, deck.id, 'bo', 'viewer');
    expect(canWrite(roleFor(db, deck.id, 'bo'))).toBe(false);

    setMember(db, deck.id, 'bo', 'editor');
    expect(canWrite(roleFor(db, deck.id, 'bo'))).toBe(true);
    expect(membersOf(db, deck.id)).toHaveLength(2);
  });

  it('will not remove the owner', () => {
    const deck = createDeck(db, { title: 'Q3 review', ownerId: 'ada' });
    removeMember(db, deck.id, 'ada');

    // A deck with no owner has nobody who can delete it or share it.
    expect(roleFor(db, deck.id, 'ada')).toBe('owner');
  });

  it('deletes the document with the deck', () => {
    const deck = createDeck(db, { title: 'Q3 review', ownerId: 'ada' });
    db.prepare('INSERT INTO documents (name, state, updated_at) VALUES (?, ?, ?)').run(
      documentNameFor(deck.id),
      new Uint8Array([1, 2, 3]),
      Date.now(),
    );

    deleteDeck(db, deck.id);

    // "Delete" that leaves the content on disk is not delete.
    expect(db.prepare('SELECT COUNT(*) AS n FROM documents').get()).toMatchObject({ n: 0 });
    expect(listDecksFor(db, 'ada')).toEqual([]);
  });

  it('maps deck ids to document names and back', () => {
    expect(deckIdFrom(documentNameFor('abc'))).toBe('abc');
    // An ad-hoc room is not a deck, and must not be mistaken for one.
    expect(deckIdFrom('openslides-fixture')).toBeUndefined();
  });
});
