import { mkdtempSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { beforeEach, describe, expect, it } from 'vitest';
import { createAssetStore, MAX_ASSET_BYTES, MAX_ASSET_PIXELS, type AssetStore } from './assets.ts';
import { openDatabase } from './db.ts';

/**
 * What the server will and will not store.
 *
 * The interesting half is the refusals. An upload route on an application that
 * serves its own origin is a way to get a file of your choosing served *from*
 * that origin, so every upload is decoded before it is believed — and written
 * back out, which is what removes whatever the camera wrote into it.
 */

const picture = (width: number, height: number) =>
  sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 80, b: 40 } },
  });

const png = (width = 40, height = 20): Promise<Buffer> => picture(width, height).png().toBuffer();
const jpeg = (width = 40, height = 20): Promise<Buffer> => picture(width, height).jpeg().toBuffer();

let db: DatabaseSync;
let store: AssetStore;
let directory: string;

beforeEach(() => {
  db = openDatabase({ file: ':memory:' });
  directory = mkdtempSync(join(tmpdir(), 'openslides-assets-'));
  store = createAssetStore({ db, directory });
});

async function put(data: Buffer, deckId = 'deck-1') {
  return store.put({ deckId, userId: 'ada', data });
}

describe('the asset store', () => {
  it('keeps a picture, and says how big it is', async () => {
    const result = await put(await png(120, 60));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.asset.deckId).toBe('deck-1');
    expect(result.asset.mime).toBe('image/png');
    expect([result.width, result.height]).toEqual([120, 60]);

    // What comes back is a real image of the size it claims.
    const stored = await sharp(await store.read(result.asset)).metadata();
    expect([stored.width, stored.height]).toEqual([120, 60]);
  });

  it('believes the file rather than the header it arrived with', async () => {
    // A JPEG announced as a PNG is a mislabelled photograph, not an attack, and
    // is stored as what it actually is.
    const result = await store.put({
      deckId: 'deck-1',
      userId: 'ada',
      mime: 'image/png',
      data: await jpeg(),
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.asset.mime).toBe('image/jpeg');
  });

  it('remembers which deck an asset belongs to — the only thing that grants access', async () => {
    const result = await put(await png(), 'deck-2');
    if (!result.ok) throw new Error('refused');

    expect(store.get(result.asset.id)?.deckId).toBe('deck-2');
    expect(store.get('not-an-id')).toBeUndefined();
  });

  it('strips the metadata a camera writes, including where the photograph was taken', async () => {
    const withLocation = await picture(60, 40)
      .withExif({
        IFD0: { Copyright: 'Ada' },
        // Where the picture was taken, which is the part that matters: sharing
        // a deck must not share somebody's address.
        IFD3: { GPSLatitudeRef: 'N', GPSLongitudeRef: 'E' },
      })
      .jpeg()
      .toBuffer();
    // The fixture really does carry it, or the assertion below proves nothing.
    expect((await sharp(withLocation).metadata()).exif).toBeDefined();

    const result = await put(withLocation);
    if (!result.ok) throw new Error('refused');

    expect((await sharp(await store.read(result.asset)).metadata()).exif).toBeUndefined();
  });

  it('scales an enormous photograph down to something a slide can use', async () => {
    const huge = await png(MAX_ASSET_PIXELS * 2, MAX_ASSET_PIXELS);
    const result = await put(huge);
    if (!result.ok) throw new Error('refused');

    expect(result.width).toBe(MAX_ASSET_PIXELS);
    expect(result.height).toBe(MAX_ASSET_PIXELS / 2);
    expect(result.asset.bytes).toBeLessThan(huge.byteLength);
  });

  it('keeps every frame of an animation', async () => {
    // Three 20×10 frames, stacked, each a different shade so the encoder cannot
    // quietly collapse them into one.
    const [width, height, frames] = [20, 10, 3];
    const raw = Buffer.alloc(width * height * frames * 3);
    for (let frame = 0; frame < frames; frame++) {
      raw.fill(60 * (frame + 1), frame * width * height * 3, (frame + 1) * width * height * 3);
    }
    const animated = await sharp(raw, {
      raw: { width, height: height * frames, channels: 3, pageHeight: height },
    })
      .gif({ loop: 0, delay: 100 })
      .toBuffer();

    const result = await put(animated);
    if (!result.ok) throw new Error('refused');

    expect(result.asset.mime).toBe('image/gif');
    expect([result.width, result.height]).toEqual([width, height]);
    // The frames survive the round trip — re-encoding one page of a GIF that
    // exists to move is the classic way to break exactly that.
    const stored = await sharp(await store.read(result.asset), { animated: true }).metadata();
    expect(stored.pages).toBe(frames);
  });

  it('refuses SVG, which is a document that can run script', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>…</script></svg>',
    );
    expect(await put(svg)).toEqual({ ok: false, reason: 'type' });
  });

  it('refuses things that are not images at all', async () => {
    expect(await put(Buffer.from('<html><script>alert(1)</script></html>'))).toEqual({
      ok: false,
      reason: 'corrupt',
    });
    expect(await put(Buffer.from('%PDF-1.7\n…'))).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('refuses a file that only pretends to decode', async () => {
    // A real PNG header with the rest of the file cut off.
    const truncated = (await png()).subarray(0, 40);
    expect(await put(truncated)).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('refuses an empty file and one over the limit', async () => {
    expect(await put(Buffer.alloc(0))).toEqual({ ok: false, reason: 'size' });
    expect(await put(Buffer.alloc(MAX_ASSET_BYTES + 1))).toEqual({ ok: false, reason: 'size' });
  });

  it('writes nothing at all when it refuses', async () => {
    await put(Buffer.from('<h1>hi</h1>'));
    expect(db.prepare('SELECT COUNT(*) AS n FROM assets').get()).toEqual({ n: 0 });
    expect(existsSync(join(directory, 'deck-1'))).toBe(false);
  });

  it('takes a deck’s images with the deck', async () => {
    const first = await put(await png());
    const other = await put(await png(), 'deck-2');
    if (!first.ok || !other.ok) throw new Error('refused');

    store.removeDeck('deck-1');

    expect(store.get(first.asset.id)).toBeUndefined();
    expect(existsSync(join(directory, 'deck-1'))).toBe(false);
    // …and leaves everybody else's alone.
    expect(store.get(other.asset.id)).toBeDefined();
    expect(readdirSync(join(directory, 'deck-2'))).toHaveLength(1);
  });
});
