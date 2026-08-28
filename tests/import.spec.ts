import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { zipSync } from 'fflate';
import { signedInPage } from './session.ts';

/**
 * Importing a reveal deck, and — the part that used to be missing — editing it
 * afterwards with its own stylesheet applied.
 *
 * An authored deck keeps its whole appearance in CSS: nothing in the markup
 * says the heading is 80px from the left. So an import that carries the markup
 * and loses the stylesheet looks, to the person who did it, exactly like an
 * import that did not work.
 */

const FIXTURE = resolve('tests/fixtures/reveal-deck');

function zipOf(files: Record<string, string>): Buffer {
  return Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries(files).map(([path, source]) => [path, new Uint8Array(readFileSync(resolve(FIXTURE, source)))]),
      ),
    ),
  );
}

async function importZip(page: Page, name: string, files: Record<string, string>): Promise<void> {
  await page.goto('/#/import');
  await page.locator('[data-testid="import-file"]').setInputFiles({
    name,
    mimeType: 'application/zip',
    buffer: zipOf(files),
  });
  await expect(page.getByTestId('import-summary')).toBeVisible({ timeout: 30_000 });
}

test('an imported deck edits with its own stylesheet applied', async ({ browser }) => {
  const page = await signedInPage(browser, 'import-theme');
  await importZip(page, 'deck.zip', {
    'deck/index.html': 'index.html',
    'deck/css/theme.css': 'css/theme.css',
    'deck/img/figure.png': 'img/figure.png',
  });
  await expect(page.getByTestId('import-summary')).toContainText('3 slides');

  await page.getByRole('link', { name: /^Open / }).click();
  await page.waitForSelector('.os-html-editor .os-authored-stage section');

  // The numbers are the fixture stylesheet's, and nothing but that stylesheet
  // can put them there.
  const heading = page.locator('.os-authored-stage section > h1');
  await expect(heading).toHaveCSS('left', '80px');
  await expect(heading).toHaveCSS('font-size', '54px');

  // The filmstrip is a second place the deck is drawn, and it needs the same
  // `.reveal .slides` shape for those selectors to reach it.
  await expect(page.locator('.os-filmstrip .os-thumbnail h1').first()).toHaveCSS('left', '80px');
});

test('says so when the deck links a stylesheet the archive does not hold', async ({ browser }) => {
  const page = await signedInPage(browser, 'import-lost-css');
  // A copy of the deck two folders deeper than the stylesheet it links: the
  // copy imports as bare markup, and the report is the only way to know why.
  await importZip(page, 'nested.zip', {
    'deck/decks/intro/index.html': 'index.html',
    'deck/css/theme.css': 'css/theme.css',
  });

  await expect(page.getByRole('heading', { name: 'What did not come across' })).toBeVisible();
  await expect(page.getByText('No stylesheet came across')).toBeVisible();
  await expect(page.getByText('decks/intro/css/theme.css')).toBeVisible();
});

test('an imported deck is edited where the stylesheet put it', async ({ browser }) => {
  const page = await signedInPage(browser, 'import-edit');
  await importZip(page, 'deck.zip', {
    'deck/index.html': 'index.html',
    'deck/css/theme.css': 'css/theme.css',
    'deck/img/figure.png': 'img/figure.png',
  });
  await page.getByRole('link', { name: /^Open / }).click();
  await page.waitForSelector('.os-html-editor .os-authored-stage section');
  await page.locator('.os-filmstrip button').nth(1).click();

  // Nothing in this deck carries inline geometry: `left: 80px` is the
  // stylesheet's. Selecting the heading must not be mistaken for moving it.
  const heading = page.locator('.os-authored-stage section > h2');
  await heading.click();
  await expect(heading).toHaveCSS('left', '80px');
  await expect(heading).toHaveCSS('top', '60px');

  // The second click lands on a resize handle, since selecting draws them over
  // the box's own edges. An ended gesture that never moved is not a move.
  await page.locator('.moveable-control').first().click();
  await expect(heading).toHaveCSS('left', '80px');
  await expect(heading).toHaveCSS('top', '60px');

  await heading.dblclick();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Edited in place');
  await page.locator('.os-speaker-notes').click();
  await expect(heading).toHaveText('Edited in place');
  await expect(heading).toHaveCSS('left', '80px');

  // …and the edit is in the document, not just on screen.
  await page.reload();
  await page.waitForSelector('.os-html-editor .os-authored-stage section');
  await page.locator('.os-filmstrip button').nth(1).click();
  await expect(page.locator('.os-authored-stage section > h2')).toHaveText('Edited in place');
});

test('the toolbar describes the text under the caret and formats only what is selected', async ({ browser }) => {
  const page = await signedInPage(browser, 'import-format');
  await importZip(page, 'deck.zip', {
    'deck/index.html': 'index.html',
    'deck/css/theme.css': 'css/theme.css',
    'deck/img/figure.png': 'img/figure.png',
  });
  await page.getByRole('link', { name: /^Open / }).click();
  await page.waitForSelector('.os-html-editor .os-authored-stage section');
  await page.locator('.os-filmstrip button').nth(1).click();

  // Nothing here carries an inline font: 40px and 24px are the stylesheet's,
  // and reading the `style` attribute instead reported 24px Arial for both.
  const size = page.locator('.os-toolbar-number');
  await page.locator('.os-authored-stage section > h2').click();
  await expect(size).toHaveValue('40');
  const body = page.locator('.os-authored-stage section > .body');
  await body.click();
  await expect(size).toHaveValue('24');

  // Bold the first four characters of the paragraph, and nothing else.
  await body.evaluate((element) => {
    const text = element.querySelector('p')!.firstChild!;
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 4);
    const selection = getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await page.getByLabel('Bold').click();

  await page.locator('.os-speaker-notes').click();
  await page.reload();
  await page.waitForSelector('.os-html-editor .os-authored-stage section');
  await page.locator('.os-filmstrip button').nth(1).click();

  const paragraph = page.locator('.os-authored-stage section > .body p');
  await expect(paragraph.locator('span')).toHaveText('This');
  await expect(paragraph.locator('span')).toHaveCSS('font-weight', '700');
  // The box itself is untouched — the old toolbar wrote the style there.
  await expect(page.locator('.os-authored-stage section > .body')).not.toHaveAttribute('style');
});
