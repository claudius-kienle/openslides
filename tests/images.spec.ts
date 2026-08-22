import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { address, newDeck, openDeck, signedInPage, signIn } from './session.ts';

/**
 * Putting a picture on a slide.
 *
 * Until now an image element took a URL and nothing else, so a deck with a
 * photograph in it required somewhere to host the photograph — which is not a
 * thing most people have, and is why this is an MVP item rather than a nicety.
 *
 * The other half of these tests is who may *see* one. An asset belongs to a
 * deck, so it is readable by exactly the people the deck is readable by; an
 * unguessable URL is not an access rule.
 */

const PICTURE = resolve('tests/fixtures/picture.png');
const IMG = '.os-canvas .os-el img.os-image__img';

async function uploadFromToolbar(page: Page): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.os-toolbar').getByRole('button', { name: 'Image', exact: true }).click();
  await (await chooser).setFiles(PICTURE);
}

test('the Image button takes a file, and the slide keeps it', async ({ page }) => {
  await signIn(page, address('images'));
  await newDeck(page);
  await uploadFromToolbar(page);

  const image = page.locator(IMG);
  await expect(image).toBeVisible();

  // Served by the collaboration server, on the origin the application came from.
  const src = await image.getAttribute('src');
  expect(src).toMatch(/^\/api\/assets\//);
  expect((await page.request.get(src!)).status()).toBe(200);

  // The fixture is 400×200, and the element takes its shape from the file
  // rather than from a default square.
  const box = await page
    .locator('.os-canvas .os-el')
    .first()
    .evaluate((node) => ({
      w: Number.parseFloat((node as HTMLElement).style.width),
      h: Number.parseFloat((node as HTMLElement).style.height),
    }));
  expect(box.w / box.h).toBeCloseTo(2, 1);

  // It is in the document, not in this tab: a reload finds it again.
  await page.reload();
  await expect(page.locator(IMG)).toHaveAttribute('src', src!);
});

test('a dropped picture lands where it was dropped', async ({ page }) => {
  await signIn(page, address('images-drop'));
  await newDeck(page);

  const bytes = readFileSync(PICTURE).toString('base64');
  await page.locator('.os-canvas').evaluate(
    async (canvas, data) => {
      const response = await fetch(`data:image/png;base64,${data}`);
      const file = new File([await response.blob()], 'picture.png', { type: 'image/png' });
      const transfer = new DataTransfer();
      transfer.items.add(file);

      const stage = canvas.querySelector('.os-stage')!;
      const rect = stage.getBoundingClientRect();
      // A quarter of the way in, so "where it was dropped" is checkable.
      const at = { clientX: rect.left + rect.width * 0.25, clientY: rect.top + rect.height * 0.25 };

      canvas.dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer: transfer, ...at }));
      canvas.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: transfer, ...at }));
    },
    bytes,
  );

  await expect(page.locator(IMG)).toBeVisible();
  const left = await page
    .locator('.os-canvas .os-el')
    .first()
    .evaluate((node) => Number.parseFloat((node as HTMLElement).style.left));
  expect(left).toBeLessThan(1280 / 2 - 100);
});

test('an uploaded picture presents, and reaches the people the deck reaches', async ({
  browser,
}) => {
  const alice = await signedInPage(browser, 'images-owner');
  const bob = await signedInPage(browser, 'images-guest');
  const mallory = await signedInPage(browser, 'images-stranger');

  const deckId = await newDeck(alice);
  await uploadFromToolbar(alice);
  const src = await alice.locator(IMG).getAttribute('src');

  const shared = await alice.request.post(`/api/decks/${deckId}/members`, {
    data: { email: address('images-guest'), role: 'viewer' },
  });
  expect(shared.ok()).toBe(true);

  // The invited viewer sees the picture on the slide and may fetch the file.
  await openDeck(bob, deckId);
  await expect(bob.locator(IMG)).toHaveAttribute('src', src!);
  expect((await bob.request.get(src!)).status()).toBe(200);

  // Somebody the deck was never shared with cannot, even holding the URL —
  // and is told the same thing they would be told about a deck: nothing.
  expect((await mallory.request.get(src!)).status()).toBe(404);

  // And it is a picture in the presentation, which is the point of adding it.
  await alice.goto(`/#/present?id=${deckId}`);
  await expect(alice.locator('.reveal img.os-image__img')).toHaveAttribute('src', src!);

  for (const page of [alice, bob, mallory]) await page.context().close();
});
