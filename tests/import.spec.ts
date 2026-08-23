import { expect, test, type Page } from '@playwright/test';
import { zipSync } from 'fflate';
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { address, signIn } from './session.ts';

/**
 * Bringing a presentation that already exists into an account.
 *
 * The fixture deck is the argument for the whole approach in miniature: its
 * markup says nothing about where anything sits, and `css/theme.css` says
 * everything. So the assertion that matters here is not "some elements
 * appeared" — it is that the boxes come back at the coordinates the stylesheet
 * put them at, which is what fails the moment the importer starts guessing
 * from markup.
 *
 * Pixels are deliberately not compared. Re-laid-out text breaks lines slightly
 * differently and a diff would drift with every font update, whereas a frame
 * that has moved is always a bug.
 */

const FIXTURE = resolve('tests/fixtures/reveal-deck');
/** reveal itself is not checked in; it is copied in beside the deck at run time. */
const REVEAL = resolve('packages/present/node_modules/reveal.js/dist');

const SLIDE = '.os-slides__item';
const ELEMENT = '.os-canvas .os-el';

let archive: string;

test.beforeAll(() => {
  const files: Record<string, Uint8Array> = {};
  for (const path of walk(FIXTURE)) {
    files[relative(FIXTURE, path).split(sep).join('/')] = new Uint8Array(readFileSync(path));
  }
  for (const name of ['reveal.js', 'reveal.css']) {
    files[`reveal/${name}`] = new Uint8Array(readFileSync(join(REVEAL, name)));
  }

  archive = join(mkdtempSync(join(tmpdir(), 'openslides-import-')), 'deck.zip');
  writeFileSync(archive, zipSync(files));
});

function walk(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

async function importFixture(page: Page): Promise<void> {
  await page.goto('/#/import');

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose a file' }).click();
  await (await chooser).setFiles(archive);

  // Measuring runs a whole reveal deck in a frame and waits for it to settle.
  await expect(page.getByTestId('import-summary')).toBeVisible({ timeout: 60_000 });
}

/** What the canvas says the element's frame is, on the 1280×720 logical canvas. */
function frameOf(page: Page, index: number) {
  return page
    .locator(ELEMENT)
    .nth(index)
    .evaluate((node) => ({
      x: Number.parseFloat((node as HTMLElement).style.left),
      y: Number.parseFloat((node as HTMLElement).style.top),
      w: Number.parseFloat((node as HTMLElement).style.width),
    }));
}

test('a reveal deck keeps the geometry its stylesheet gave it', async ({ page }) => {
  await signIn(page, address('import'));
  await importFixture(page);

  await expect(page.getByTestId('import-summary')).toContainText('3 slides, 5 elements');
  await expect(page.getByTestId('import-summary')).toContainText('A deck with its geometry in CSS');

  await page.getByRole('link', { name: /^Open / }).click();
  await page.waitForSelector('.os-canvas .os-stage--edit');
  await expect(page.locator(SLIDE)).toHaveCount(3);

  // Slide 1: one heading, placed only by `section > h1 { left: 80px; top: 260px }`.
  await expect(page.locator(ELEMENT)).toHaveCount(1);
  expect(await frameOf(page, 0)).toMatchObject({ x: 80, y: 260, w: 1120 });
  await expect(page.locator(ELEMENT).first()).toContainText('Geometry in CSS');

  // Slide 2: a heading and a body at different widths — the case a markup
  // parser gets wrong, because the markup is identical either way.
  await page.locator(SLIDE).nth(1).click();
  await expect(page.locator(ELEMENT)).toHaveCount(2);
  expect(await frameOf(page, 0)).toMatchObject({ x: 80, y: 60, w: 1120 });
  expect(await frameOf(page, 1)).toMatchObject({ x: 80, y: 160, w: 700 });

  // Slide 3: the picture, at the size and place the stylesheet gave it.
  await page.locator(SLIDE).nth(2).click();
  await expect(page.locator(ELEMENT)).toHaveCount(2);
  expect(await frameOf(page, 1)).toMatchObject({ x: 840, y: 200, w: 320 });
});

test('an imported picture is stored with the deck, not embedded in it', async ({ page }) => {
  await signIn(page, address('import-assets'));
  await importFixture(page);

  await page.getByRole('link', { name: /^Open / }).click();
  await page.waitForSelector('.os-canvas .os-stage--edit');
  await page.locator(SLIDE).nth(2).click();

  const image = page.locator(`${ELEMENT} img.os-image__img`);
  await expect(image).toBeVisible();

  // Not the `data:` URI the deck was flattened into: a real asset on the
  // server, which is what keeps the document small and shareable.
  const src = await image.getAttribute('src');
  expect(src).toMatch(/^\/api\/assets\//);
  expect((await page.request.get(src!)).status()).toBe(200);
});

/**
 * A document that stands on its own — no reveal, no stylesheet, no pictures.
 * Pasting markup is what slides.com's own import takes, and it has to work
 * without any of the machinery the archive path relies on.
 */
const PASTED = `<!doctype html>
<html><head><title>Pasted deck</title><style>
  .reveal .slides section { position: relative; width: 1280px; height: 720px; }
  .reveal .slides section > h2 { position: absolute; left: 120px; top: 90px; width: 900px; margin: 0; font-size: 44px; }
</style></head>
<body><div class="reveal"><div class="slides">
  <section><h2>Pasted straight in</h2></section>
  <section><h2>And a second one</h2></section>
</div></div></body></html>`;

test('markup pasted in is a deck too', async ({ page }) => {
  await signIn(page, address('import-paste'));
  await page.goto('/#/import');

  await page.getByRole('button', { name: 'Paste markup' }).click();
  await page.getByLabel(/The deck's HTML/).fill(PASTED);
  await page.getByRole('button', { name: 'Import this markup' }).click();

  await expect(page.getByTestId('import-summary')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('import-summary')).toContainText('2 slides, 2 elements');

  await page.getByRole('link', { name: /^Open / }).click();
  await page.waitForSelector('.os-canvas .os-stage--edit');
  expect(await frameOf(page, 0)).toMatchObject({ x: 120, y: 90, w: 900 });
});

test('the imported deck is in the library, and stays there', async ({ page }) => {
  await signIn(page, address('import-library'));
  await importFixture(page);

  await page.getByRole('link', { name: 'Your decks' }).click();
  const deck = page.getByRole('link', { name: 'A deck with its geometry in CSS' });
  await expect(deck).toBeVisible();

  // The library is the server's answer, and the slides came over the socket —
  // so this is the whole round trip, not this tab's memory of it.
  await deck.click();
  await expect(page.locator(SLIDE)).toHaveCount(3);
  await page.reload();
  await expect(page.locator(SLIDE)).toHaveCount(3);
});

/**
 * The deck this importer was built against — 70 slides, a master painted in
 * five background layers, 177 equations and 56 pictures.
 *
 * It is not in the repository: it is somebody's real presentation and it is
 * 7.8 MB. Point `PROMI_DECK` at a checkout to run it, which is the only way to
 * find out what the fixture above is too small to notice.
 */
const REAL = process.env.PROMI_DECK;

test.describe('a real deck', () => {
  test.skip(!REAL, 'set PROMI_DECK to a reveal checkout to run this');
  test.setTimeout(300_000);

  test('arrives with its master, its numbering and its pictures', async ({ page }) => {
    const root = resolve(REAL!);
    const files: Record<string, Uint8Array> = {};
    for (const path of walk(root)) {
      const key = relative(root, path).split(sep).join('/');
      // `build/` is output and `.git` is history; neither is referenced by the
      // deck, and inlining walks references rather than the whole tree anyway.
      if (key.startsWith('build/') || key.startsWith('.git/')) continue;
      files[key] = new Uint8Array(readFileSync(path));
    }

    const real = join(mkdtempSync(join(tmpdir(), 'openslides-real-')), 'deck.zip');
    writeFileSync(real, zipSync(files));

    await signIn(page, address('import-real'));
    await page.goto('/#/import');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Choose a file' }).click();
    await (await chooser).setFiles(real);

    // Several plausible decks in there; take the biggest.
    await page.getByRole('button', { name: /^decks\/01-foundations/ }).click();
    await expect(page.getByTestId('import-summary')).toBeVisible({ timeout: 240_000 });

    // The master is no longer reported as lost — it is painted.
    await expect(page.getByText("The slide master's artwork")).toHaveCount(0);

    await page.getByRole('link', { name: /^Open / }).click();
    await page.waitForSelector('.os-canvas .os-stage--edit');

    const painted = await page
      .locator('.os-canvas .os-stage--edit')
      .evaluate((node) => (node as HTMLElement).style.backgroundImage.split('url(').length - 1);
    expect(painted, 'the stage paints the master layers').toBeGreaterThan(1);

    // Hoisted to the deck, not copied onto seventy slides: the inspector offers
    // one master to edit, and editing it is what moves all of them.
    await page.locator('.os-inspector summary', { hasText: 'Deck' }).click();
    await expect(page.getByRole('heading', { name: 'Slide master' })).toBeVisible();
    // Its layers are there to edit, which is what "hoisted" has to mean.
    await expect(page.getByRole('heading', { name: 'Layer 1' })).toBeVisible();

    // The theme's own text came across, and it cannot be dragged away.
    expect(await page.locator('.os-canvas .os-el[data-locked]').count()).toBeGreaterThan(0);
  });
});
