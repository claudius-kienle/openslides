import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { DeckRole } from './auth/ticket.ts';

/**
 * Decks, and who may do what to them.
 *
 * This is the file that makes the statement in the README — "a relay with a
 * database and no application logic" — stop being true. It is worth being
 * deliberate about: the server still knows nothing about slides, elements or
 * text. It knows that a document has an owner and a guest list, which is the
 * least a server can know and still be able to refuse someone.
 *
 * The document itself lives in `documents`, keyed by `deck:<id>`, and is
 * written only by `persistence.ts`. Deleting a deck deletes it there too —
 * otherwise "delete" would mean "forget the name of".
 */
export interface DeckRow {
  id: string;
  title: string;
  ownerId: string;
  createdAt: number;
  updatedAt: number;
}

export interface DeckSummary extends DeckRow {
  role: DeckRole;
  /** Display name of the owner, for a library shared with other people. */
  ownerName: string;
}

export interface Member {
  userId: string;
  name: string;
  email: string;
  role: DeckRole;
}

export interface Invite {
  email: string;
  role: DeckRole;
  createdAt: number;
}

/** The Hocuspocus document name for a deck. The socket namespace, in one place. */
export function documentNameFor(deckId: string): string {
  return `deck:${deckId}`;
}

/** The inverse. Returns undefined for a room that is not an owned deck. */
export function deckIdFrom(documentName: string): string | undefined {
  return documentName.startsWith('deck:') ? documentName.slice('deck:'.length) : undefined;
}

export function createDeck(db: DatabaseSync, input: { title: string; ownerId: string }): DeckRow {
  const now = Date.now();
  const deck: DeckRow = {
    id: randomUUID(),
    title: input.title,
    ownerId: input.ownerId,
    createdAt: now,
    updatedAt: now,
  };

  db.prepare('INSERT INTO decks (id, title, owner_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(
    deck.id,
    deck.title,
    deck.ownerId,
    deck.createdAt,
    deck.updatedAt,
  );
  db.prepare("INSERT INTO deck_members (deck_id, user_id, role) VALUES (?, ?, 'owner')").run(
    deck.id,
    deck.ownerId,
  );

  return deck;
}

export function listDecksFor(db: DatabaseSync, userId: string): DeckSummary[] {
  const rows = db
    .prepare(
      `SELECT d.id, d.title, d.owner_id, d.created_at, d.updated_at, m.role, u.name AS owner_name
         FROM decks d
         JOIN deck_members m ON m.deck_id = d.id AND m.user_id = ?
         LEFT JOIN "user" u ON u.id = d.owner_id
        ORDER BY d.updated_at DESC`,
    )
    .all(userId) as Array<Record<string, string | number | null>>;

  return rows.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    ownerId: String(row.owner_id),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    role: row.role as DeckRole,
    ownerName: String(row.owner_name ?? 'Someone'),
  }));
}

export function getDeck(db: DatabaseSync, deckId: string): DeckRow | undefined {
  const row = db.prepare('SELECT * FROM decks WHERE id = ?').get(deckId) as
    | Record<string, string | number>
    | undefined;
  if (!row) return undefined;

  return {
    id: String(row.id),
    title: String(row.title),
    ownerId: String(row.owner_id),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

export function renameDeck(db: DatabaseSync, deckId: string, title: string): void {
  db.prepare('UPDATE decks SET title = ?, updated_at = ? WHERE id = ?').run(title, Date.now(), deckId);
}

export function touchDeck(db: DatabaseSync, deckId: string): void {
  db.prepare('UPDATE decks SET updated_at = ? WHERE id = ?').run(Date.now(), deckId);
}

export function deleteDeck(db: DatabaseSync, deckId: string): void {
  db.prepare('DELETE FROM deck_members WHERE deck_id = ?').run(deckId);
  db.prepare('DELETE FROM deck_invites WHERE deck_id = ?').run(deckId);
  db.prepare('DELETE FROM documents WHERE name = ?').run(documentNameFor(deckId));
  db.prepare('DELETE FROM decks WHERE id = ?').run(deckId);
}

export function roleFor(db: DatabaseSync, deckId: string, userId: string): DeckRole | undefined {
  const row = db
    .prepare('SELECT role FROM deck_members WHERE deck_id = ? AND user_id = ?')
    .get(deckId, userId) as { role?: string } | undefined;
  return row?.role as DeckRole | undefined;
}

export function canWrite(role: DeckRole | undefined): boolean {
  return role === 'owner' || role === 'editor';
}

export function membersOf(db: DatabaseSync, deckId: string): Member[] {
  const rows = db
    .prepare(
      `SELECT m.user_id, m.role, u.name, u.email
         FROM deck_members m
         LEFT JOIN "user" u ON u.id = m.user_id
        WHERE m.deck_id = ?
        ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END, u.email`,
    )
    .all(deckId) as Array<Record<string, string | null>>;

  return rows.map((row) => ({
    userId: String(row.user_id),
    name: String(row.name ?? ''),
    email: String(row.email ?? ''),
    role: row.role as DeckRole,
  }));
}

export function invitesOf(db: DatabaseSync, deckId: string): Invite[] {
  const rows = db
    .prepare('SELECT email, role, created_at FROM deck_invites WHERE deck_id = ? ORDER BY email')
    .all(deckId) as Array<Record<string, string | number>>;

  return rows.map((row) => ({
    email: String(row.email),
    role: row.role as DeckRole,
    createdAt: Number(row.created_at),
  }));
}

export type ShareResult = { kind: 'member'; userId: string } | { kind: 'invited' };

/**
 * Share a deck with an address. If somebody already has an account with it they
 * become a member immediately; if not, the invitation waits for them — see
 * `claimInvites`. The caller cannot tell the difference apart from the return
 * value, which is the point: inviting a colleague should not require knowing
 * whether they have signed up yet.
 */
export function shareDeck(
  db: DatabaseSync,
  input: { deckId: string; email: string; role: 'editor' | 'viewer'; invitedBy: string },
): ShareResult {
  const email = input.email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM "user" WHERE lower(email) = ?').get(email) as
    | { id?: string }
    | undefined;

  if (existing?.id) {
    setMember(db, input.deckId, existing.id, input.role);
    return { kind: 'member', userId: existing.id };
  }

  db.prepare(
    `INSERT INTO deck_invites (deck_id, email, role, invited_by, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(deck_id, email) DO UPDATE SET role = excluded.role`,
  ).run(input.deckId, email, input.role, input.invitedBy, Date.now());

  return { kind: 'invited' };
}

export function setMember(db: DatabaseSync, deckId: string, userId: string, role: DeckRole): void {
  db.prepare(
    `INSERT INTO deck_members (deck_id, user_id, role) VALUES (?, ?, ?)
     ON CONFLICT(deck_id, user_id) DO UPDATE SET role = excluded.role`,
  ).run(deckId, userId, role);
}

export function removeMember(db: DatabaseSync, deckId: string, userId: string): void {
  // The owner is not removable: a deck with no owner has nobody who can delete
  // it, share it, or take it back.
  db.prepare("DELETE FROM deck_members WHERE deck_id = ? AND user_id = ? AND role != 'owner'").run(
    deckId,
    userId,
  );
}

export function removeInvite(db: DatabaseSync, deckId: string, email: string): void {
  db.prepare('DELETE FROM deck_invites WHERE deck_id = ? AND lower(email) = ?').run(
    deckId,
    email.trim().toLowerCase(),
  );
}

/**
 * Turns every invitation addressed to this person into a membership.
 *
 * Called when an account is created, so that following the link in an
 * invitation lands you in the deck rather than in an empty library.
 */
export function claimInvites(db: DatabaseSync, user: { id: string; email: string }): number {
  const email = user.email.trim().toLowerCase();
  const invites = db
    .prepare('SELECT deck_id, role FROM deck_invites WHERE lower(email) = ?')
    .all(email) as Array<{ deck_id: string; role: string }>;

  for (const invite of invites) setMember(db, invite.deck_id, user.id, invite.role as DeckRole);
  db.prepare('DELETE FROM deck_invites WHERE lower(email) = ?').run(email);

  return invites.length;
}
