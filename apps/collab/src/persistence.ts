import { Database } from '@hocuspocus/extension-database';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import * as Y from 'yjs';

/**
 * Server-side persistence.
 *
 * `node:sqlite` is built into Node, so this is a real database with no
 * dependency and no infrastructure to run beside the process. The SQL is
 * deliberately ordinary — one table, two statements — because the point of
 * keeping it here is that swapping in Postgres later means rewriting this file
 * and nothing else.
 *
 * What is stored is `Y.encodeStateAsUpdate(doc)`: the whole document as a single
 * compacted update, not an append-only log of every keystroke. Yjs garbage
 * collects deleted content when it re-encodes, so a document that is edited all
 * day does not grow without bound. The cost is that history beyond the undo
 * stack is not recoverable, which is what round 6 buys deliberately rather than
 * inheriting by accident.
 */
export interface PersistenceOptions {
  /** SQLite file. `:memory:` is honoured, which is what the tests use. */
  file: string;
}

export function createPersistence({ file }: PersistenceOptions): Database {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);

  // WAL keeps a reader from blocking the write that follows someone's edit.
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      name       TEXT PRIMARY KEY,
      state      BLOB NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);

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
      upsert.run(documentName, state, Date.now());
    },
  });
}
