/**
 * Every raster the shell needs, from the two things that are drawn by hand:
 * `public/logo.svg` and `docs/banner.jpg`.
 *
 * They are committed rather than built, because they are wanted by the browser
 * before any bundle runs and because they change roughly never. This script is
 * how they are re-made when the mark does change — run `node scripts/icons.mjs`
 * from `apps/web` and commit what it writes.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '..');
const publicDir = join(web, 'public');
const logo = join(publicDir, 'logo.svg');
const banner = join(web, '..', '..', 'docs', 'banner.jpg');

/** The application's own background, so an opaque icon is the product's colour. */
const GROUND = '#0b0d12';

/** SVG is rasterised through a bitmap, so ask for one far larger than the target. */
const render = (size) => sharp(logo, { density: 1200 }).resize(size, size).png({ compressionLevel: 9 });

/**
 * A launcher icon is drawn behind a mask the platform chooses, and a mark that
 * reaches the edge loses its corners to it. The safe area is the middle 80%.
 */
async function onGround(size, inset) {
  const art = await render(Math.round(size * (1 - 2 * inset))).toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: GROUND } })
    .composite([{ input: art, gravity: 'centre' }])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/**
 * An `.ico` holding PNGs, which every browser that still asks for `favicon.ico`
 * understands. The directory is six bytes and sixteen per image, so writing it
 * by hand is cheaper than a dependency that does nothing else.
 */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // 1 = icon
  header.writeUInt16LE(images.length, 4);

  let offset = 6 + images.length * 16;
  const entries = images.map(({ size, data }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // 0 means 256
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2); // palette size
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // colour planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });

  return Buffer.concat([header, ...entries, ...images.map((image) => image.data)]);
}

const write = async (name, data) => {
  await writeFile(join(publicDir, name), data);
  console.log(`${name}  ${(data.length / 1024).toFixed(1)} kB`);
};

await mkdir(publicDir, { recursive: true });

await write('icon-192.png', await render(192).toBuffer());
await write('icon-512.png', await render(512).toBuffer());
// Apple applies its own rounding and no transparency, so the icon is full-bleed
// on the product's own background with a little breathing room.
await write('apple-touch-icon.png', await onGround(180, 0.12));
await write('icon-maskable-512.png', await onGround(512, 0.2));

await write(
  'favicon.ico',
  ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await render(size).toBuffer() })))),
);

/*
 * The card a link to this shows in a chat window. The banner is wider than the
 * 1.91:1 those want, so it is fitted onto its own white rather than cropped —
 * a mark with its edges cut off is worse than one with room around it.
 */
await write(
  'og.png',
  await sharp(banner)
    .resize(1160, 590, { fit: 'contain', background: '#ffffff' })
    .extend({ top: 20, bottom: 20, left: 20, right: 20, background: '#ffffff' })
    .flatten({ background: '#ffffff' })
    .png({ compressionLevel: 9 })
    .toBuffer(),
);
