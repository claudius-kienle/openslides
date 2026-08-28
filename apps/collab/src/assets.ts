import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';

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
 * **Only pictures, and only ones that decode.** Every upload goes through
 * sharp: the format comes from the file rather than from the header the client
 * sent, an image that cannot be decoded is not an image, and what is stored is
 * what sharp writes back out. That last part is the point — re-encoding is what
 * strips EXIF, and a photograph taken on a phone carries the coordinates of the
 * place it was taken. Sharing a deck should not share somebody's address.
 *
 * SVG is refused outright, decodable or not: it is a document that can run
 * script, and it would run it on this application's own origin, next to the
 * session cookie.
 */

export const MAX_ASSET_BYTES = 10 * 1024 * 1024;

/**
 * The longest edge kept. A 12-megapixel photograph on a 1280×720 stage is
 * nine-tenths bytes nobody will ever see — and every one of them is downloaded
 * again by every person the deck is shared with.
 */
export const MAX_ASSET_PIXELS = 4096;

/** sharp's name for a format → the type it is served as. */
const ACCEPTED = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
} as const satisfies Record<string, string>;

type AcceptedFormat = keyof typeof ACCEPTED;

function accepted(format: string | undefined): format is AcceptedFormat {
  return format !== undefined && format in ACCEPTED;
}

export const ACCEPTED_MIMES = Object.values(ACCEPTED);

export interface AssetRow {
  id: string;
  deckId: string;
  mime: string;
  bytes: number;
  createdBy: string;
  createdAt: number;
}

export type PutResult =
  | { ok: true; asset: AssetRow; width: number; height: number }
  | { ok: false; reason: 'type' | 'size' | 'corrupt' };

export interface AssetStore {
  put(input: { deckId: string; userId: string; mime?: string; data: Buffer }): Promise<PutResult>;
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
    join(root, asset.deckId, 'assets', asset.id);

  return {
    async put({ deckId, userId, data }) {
      if (data.byteLength === 0 || data.byteLength > MAX_ASSET_BYTES) {
        return { ok: false, reason: 'size' };
      }

      const processed = await normalise(data);
      if (!processed.ok) return processed;

      const asset: AssetRow = {
        id: randomUUID(),
        deckId,
        mime: processed.mime,
        bytes: processed.data.byteLength,
        createdBy: userId,
        createdAt: Date.now(),
      };

      mkdirSync(join(root, deckId, 'assets'), { recursive: true });
      await writeFile(pathFor(asset), processed.data);
      db.prepare(
        'INSERT INTO assets (id, deck_id, mime, bytes, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(asset.id, asset.deckId, asset.mime, asset.bytes, asset.createdBy, asset.createdAt);

      return { ok: true, asset, width: processed.width, height: processed.height };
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

/**
 * Decode, check, resize if it is enormous, and write back out.
 *
 * The client's `Content-Type` is not consulted at all: what a file *is* comes
 * from decoding it, which is both the strongest check available and the reason
 * a mislabelled-but-perfectly-good photograph is accepted rather than refused.
 * Animated images are read with every frame, so a GIF that is the whole point of
 * a slide does not arrive as its own first frame.
 */
async function normalise(
  data: Buffer,
): Promise<
  { ok: true; data: Buffer; mime: string; width: number; height: number } | { ok: false; reason: 'type' | 'corrupt' }
> {
  let image = sharp(data, { animated: true, failOn: 'error' });

  let metadata;
  try {
    metadata = await image.metadata();
  } catch {
    return { ok: false, reason: 'corrupt' };
  }

  const format = metadata.format;
  if (!accepted(format)) return { ok: false, reason: 'type' };
  const mime = ACCEPTED[format];

  // `pageHeight` is the frame height of an animated image; `height` is every
  // frame stacked, which is not a size anybody means.
  const width = metadata.width ?? 0;
  const height = metadata.pageHeight ?? metadata.height ?? 0;
  if (width === 0 || height === 0) return { ok: false, reason: 'corrupt' };

  if (Math.max(width, height) > MAX_ASSET_PIXELS) {
    image = image.resize({
      width: width >= height ? MAX_ASSET_PIXELS : undefined,
      height: height > width ? MAX_ASSET_PIXELS : undefined,
      fit: 'inside',
      withoutEnlargement: true,
    });
  }

  try {
    // No `withMetadata()`: the metadata is exactly what is not wanted here.
    const output = await image.toFormat(format).toBuffer({ resolveWithObject: true });
    return {
      ok: true,
      data: output.data,
      mime,
      width: output.info.width,
      height: output.info.pageHeight ?? output.info.height,
    };
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
}

/** The URL an element's `src` carries. Same origin as the application. */
export function assetUrl(id: string): string {
  return `/api/assets/${id}`;
}
