import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * The one database handle.
 *
 * Everything in this process shares it: the document store, the accounts tables
 * Better Auth manages, and the deck/membership tables below. That is not
 * tidiness — `:memory:` is scoped to a *connection*, so a second handle opened
 * on the same name would be a second, empty database, and the browser tests run
 * the server exactly that way.
 *
 * The SQL here stays deliberately ordinary. Swapping SQLite for Postgres should
 * be a rewrite of this file and `persistence.ts`, not an excavation.
 */
export interface DatabaseOptions {
  /** SQLite file. `:memory:` is honoured, which is what the tests use. */
  file: string;
}

export function openDatabase({ file }: DatabaseOptions): DatabaseSync {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);

  // WAL keeps a reader from blocking the write that follows someone's edit.
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      name       TEXT PRIMARY KEY,
      state      BLOB NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS decks (
      id         TEXT PRIMARY KEY,
      title      TEXT NOT NULL,
      owner_id   TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS deck_members (
      deck_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role    TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
      PRIMARY KEY (deck_id, user_id)
    );

    /*
     * An invitation is addressed to an email because the person invited usually
     * has no account yet. It becomes a membership the moment they have one.
     */
    CREATE TABLE IF NOT EXISTS deck_invites (
      deck_id    TEXT NOT NULL,
      email      TEXT NOT NULL,
      role       TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
      invited_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (deck_id, email)
    );

    /*
     * An uploaded image. The bytes are on disk — SQLite would hold them
     * happily and then every backup, every read and every WAL checkpoint would
     * carry them — and the row is what says which deck they belong to, which is
     * the only thing that decides who may fetch them.
     */
    CREATE TABLE IF NOT EXISTS assets (
      id         TEXT PRIMARY KEY,
      deck_id    TEXT NOT NULL,
      mime       TEXT NOT NULL,
      bytes      INTEGER NOT NULL,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS assets_deck ON assets (deck_id);
    CREATE INDEX IF NOT EXISTS deck_members_user ON deck_members (user_id);
    CREATE INDEX IF NOT EXISTS deck_invites_email ON deck_invites (email);
  `);

  return db;
}
