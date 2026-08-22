import { mkdtempSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { createAssetStore, MAX_ASSET_BYTES, type AssetStore } from './assets.ts';
import { openDatabase } from './db.ts';

/**
 * What the server will and will not store.
 *
 * The interesting half is the refusals. An upload route on an application that
 * serves its own origin is a way to get a file of your choosing served *from*
 * that origin, so a picture has to be a picture: the declared type is checked
 * against a whitelist and the bytes are checked against the declared type.
 */

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32),
]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);

let db: DatabaseSync;
let store: AssetStore;
let directory: string;

beforeEach(() => {
  db = openDatabase({ file: ':memory:' });
  directory = mkdtempSync(join(tmpdir(), 'openslides-assets-'));
  store = createAssetStore({ db, directory });
});

async function put(mime: string, data: Buffer, deckId = 'deck-1') {
  return store.put({ deckId, userId: 'ada', mime, data });
}

describe('the asset store', () => {
  it('keeps a picture, and hands back the bytes it was given', async () => {
    const result = await put('image/png', PNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.asset.deckId).toBe('deck-1');
    expect(result.asset.bytes).toBe(PNG.byteLength);
    expect(await store.read(result.asset)).toEqual(PNG);
  });

  it('remembers which deck an asset belongs to — the only thing that grants access', async () => {
    const result = await put('image/jpeg', JPEG, 'deck-2');
    if (!result.ok) throw new Error('refused');

    expect(store.get(result.asset.id)?.deckId).toBe('deck-2');
    expect(store.get('not-an-id')).toBeUndefined();
  });

  it('tolerates the charset browsers append to a content type', async () => {
    expect((await put('image/png; charset=binary', PNG)).ok).toBe(true);
  });

  it('refuses SVG, which is a document that can run script', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>…</script></svg>');
    expect(await put('image/svg+xml', svg)).toEqual({ ok: false, reason: 'type' });
  });

  it('refuses anything that is not on the list', async () => {
    expect(await put('text/html', Buffer.from('<h1>hi</h1>'))).toEqual({ ok: false, reason: 'type' });
    expect(await put('application/pdf', Buffer.from('%PDF-1.7'))).toEqual({
      ok: false,
      reason: 'type',
    });
  });

  it('refuses a file whose bytes disagree with its declared type', async () => {
    const html = Buffer.from('<html><script>alert(1)</script></html>');
    expect(await put('image/png', html)).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('refuses an empty file and one over the limit', async () => {
    expect(await put('image/png', Buffer.alloc(0))).toEqual({ ok: false, reason: 'size' });

    const huge = Buffer.concat([PNG, Buffer.alloc(MAX_ASSET_BYTES)]);
    expect(await put('image/png', huge)).toEqual({ ok: false, reason: 'size' });
  });

  it('writes nothing at all when it refuses', async () => {
    await put('text/html', Buffer.from('<h1>hi</h1>'));
    expect(db.prepare('SELECT COUNT(*) AS n FROM assets').get()).toEqual({ n: 0 });
    expect(existsSync(join(directory, 'deck-1'))).toBe(false);
  });

  it('takes a deck’s images with the deck', async () => {
    const first = await put('image/png', PNG);
    const other = await put('image/png', PNG, 'deck-2');
    if (!first.ok || !other.ok) throw new Error('refused');

    store.removeDeck('deck-1');

    expect(store.get(first.asset.id)).toBeUndefined();
    expect(existsSync(join(directory, 'deck-1'))).toBe(false);
    // …and leaves everybody else's alone.
    expect(store.get(other.asset.id)).toBeDefined();
    expect(readdirSync(join(directory, 'deck-2'))).toHaveLength(1);
  });
});
