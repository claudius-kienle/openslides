import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

/**
 * Uploaded images.
 *
 * The one thing the server stores that is not a document. A deck's images used
 * to have to live at some URL the author already had, which meant that putting
 * a picture on a slide required a web host — a requirement nobody has ever
 * described as reasonable.
 *
 * Two rules shape the whole file:
 *
 * **An asset belongs to a deck.** Not to a user and not to the world: the row
 * names a deck, and every read resolves the caller's role in that deck first.
 * An unguessable id is not an access rule, it is a way of avoiding one.
 *
 * **Only pictures, and only ones that are what they claim.** The content type
 * is checked against a whitelist *and* against the file's first bytes. SVG is
 * refused outright — it is a document that can run script, and it would run it
 * on this application's own origin, next to the session cookie.
 */

export const MAX_ASSET_BYTES = 10 * 1024 * 1024;

/** Mime → the bytes a file of that type starts with. */
const SIGNATURES: Record<string, (bytes: Buffer) => boolean> = {
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/gif': (b) => b.subarray(0, 6).toString('ascii').startsWith('GIF8'),
  'image/webp': (b) =>
    b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP',
};

export const ACCEPTED_MIMES = Object.keys(SIGNATURES);

export interface AssetRow {
  id: string;
  deckId: string;
  mime: string;
  bytes: number;
  createdBy: string;
  createdAt: number;
}

export type PutResult =
  | { ok: true; asset: AssetRow }
  | { ok: false; reason: 'type' | 'size' | 'corrupt' };

export interface AssetStore {
  put(input: { deckId: string; userId: string; mime: string; data: Buffer }): Promise<PutResult>;
  get(id: string): AssetRow | undefined;
  read(asset: AssetRow): Promise<Buffer>;
  /** Removes every asset of a deck, on disk and in the table. */
  removeDeck(deckId: string): void;
}

export interface AssetStoreOptions {
  db: DatabaseSync;
  /** Where the bytes go. Created on first use. */
  directory: string;
}

export function createAssetStore({ db, directory }: AssetStoreOptions): AssetStore {
  const root = resolve(directory);

  const pathFor = (asset: Pick<AssetRow, 'id' | 'deckId'>): string =>
    join(root, asset.deckId, asset.id);

  return {
    async put({ deckId, userId, mime, data }) {
      const type = mime.split(';')[0]!.trim().toLowerCase();
      const signature = SIGNATURES[type];
      if (!signature) return { ok: false, reason: 'type' };
      if (data.byteLength === 0 || data.byteLength > MAX_ASSET_BYTES) return { ok: false, reason: 'size' };
      // A file whose bytes disagree with its declared type is either broken or
      // an attempt to have something else served from this origin.
      if (!signature(data)) return { ok: false, reason: 'corrupt' };

      const asset: AssetRow = {
        id: randomUUID(),
        deckId,
        mime: type,
        bytes: data.byteLength,
        createdBy: userId,
        createdAt: Date.now(),
      };

      mkdirSync(join(root, deckId), { recursive: true });
      await writeFile(pathFor(asset), data);
      db.prepare(
        'INSERT INTO assets (id, deck_id, mime, bytes, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(asset.id, asset.deckId, asset.mime, asset.bytes, asset.createdBy, asset.createdAt);

      return { ok: true, asset };
    },

    get(id) {
      const row = db
        .prepare('SELECT id, deck_id, mime, bytes, created_by, created_at FROM assets WHERE id = ?')
        .get(id) as Record<string, string | number> | undefined;
      if (!row) return undefined;

      return {
        id: String(row.id),
        deckId: String(row.deck_id),
        mime: String(row.mime),
        bytes: Number(row.bytes),
        createdBy: String(row.created_by),
        createdAt: Number(row.created_at),
      };
    },

    read(asset) {
      return readFile(pathFor(asset));
    },

    removeDeck(deckId) {
      db.prepare('DELETE FROM assets WHERE deck_id = ?').run(deckId);
      rmSync(join(root, deckId), { recursive: true, force: true });
    },
  };
}

/** The URL an element's `src` carries. Same origin as the application. */
export function assetUrl(id: string): string {
  return `/api/assets/${id}`;
}
