import { Database } from '@hocuspocus/extension-database';
import type { DatabaseSync } from 'node:sqlite';
import * as Y from 'yjs';
import { deckIdFrom, touchDeck } from './decks.ts';

/**
 * Server-side persistence.
 *
 * `node:sqlite` is built into Node, so this is a real database with no
 * dependency and no infrastructure to run beside the process. The SQL is
 * deliberately ordinary — one table, two statements — because the point of
 * keeping it here is that swapping in Postgres later means rewriting this file
 * and nothing else.
 *
 * The handle is passed in rather than opened here: accounts and documents share
 * one database, and `:memory:` is scoped to a connection, so opening a second
 * one would quietly produce a second, empty database (see `db.ts`).
 *
 * What is stored is `Y.encodeStateAsUpdate(doc)`: the whole document as a single
 * compacted update, not an append-only log of every keystroke. Yjs garbage
 * collects deleted content when it re-encodes, so a document that is edited all
 * day does not grow without bound. The cost is that history beyond the undo
 * stack is not recoverable, which is what round 6 buys deliberately rather than
 * inheriting by accident.
 */
export interface PersistenceOptions {
  db: DatabaseSync;
}

export function createPersistence({ db }: PersistenceOptions): Database {
  const select = db.prepare('SELECT state FROM documents WHERE name = ?');
  const upsert = db.prepare(`
    INSERT INTO documents (name, state, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at
  `);

  return new Database({
    fetch: async ({ documentName }) => {
      const row = select.get(documentName) as { state?: Uint8Array } | undefined;
      return row?.state ? new Uint8Array(row.state) : null;
    },

    store: async ({ documentName, document }) => {
      // Re-encoding rather than storing the incoming update keeps one row per
      // document, and lets Yjs drop tombstones it no longer needs.
      const state = Y.encodeStateAsUpdate(document);
      const now = Date.now();
      upsert.run(documentName, state, now);

      // A deck's library entry should say when it was last worked on, and this
      // is the only place that knows.
      const deckId = deckIdFrom(documentName);
      if (deckId) touchDeck(db, deckId);
    },
  });
}
