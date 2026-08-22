import { expect, test, type Page } from '@playwright/test';
import { address, newDeck, signIn } from './session.ts';

/**
 * Presenting a deck somebody is in the middle of writing.
 *
 * Two things a presenter finds out at the worst possible moment: that the
 * presentation opens on slide one however far into the deck they were, and that
 * a co-author still typing makes the projected deck blink. Both are asserted
 * here, on the deck the editor actually produced.
 */

const SLIDE = '.os-slides__item';

async function deckOfThreeSlides(page: Page): Promise<string> {
  await signIn(page, address('presenter'));
  const deckId = await newDeck(page);

  await page.waitForSelector('.os-canvas .os-stage--edit');
  for (let i = 0; i < 2; i++) await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.locator(SLIDE)).toHaveCount(3);

  return deckId;
}

/** The slide reveal has open, by the id the renderer stamps on every section. */
async function presentedSlideId(page: Page): Promise<string | null> {
  await page.waitForSelector('.reveal section.present');
  return page.locator('.reveal section.present').getAttribute('data-slide-id');
}

test('F5 presents the slide you are looking at, not the first one', async ({ page, context }) => {
  await deckOfThreeSlides(page);

  await page.locator(SLIDE).nth(2).click();
  const expected = await page
    .locator('.os-canvas .os-stage--edit')
    .getAttribute('data-slide-id');

  const opened = context.waitForEvent('page');
  await page.keyboard.press('F5');
  const presentation = await opened;

  expect(await presentedSlideId(presentation)).toBe(expected);
});

test('the Present button starts where the editor is too', async ({ page, context }) => {
  await deckOfThreeSlides(page);
  await page.locator(SLIDE).nth(1).click();

  const opened = context.waitForEvent('page');
  await page.getByRole('link', { name: 'Present' }).click();
  const presentation = await opened;

  expect(await presentedSlideId(presentation)).toBe(
    await page.locator('.os-canvas .os-stage--edit').getAttribute('data-slide-id'),
  );
});

test('a presentation follows an edit without losing the presenter’s place', async ({
  page,
  context,
}) => {
  const deckId = await deckOfThreeSlides(page);

  const presentation = await context.newPage();
  await presentation.goto(`/#/present?id=${deckId}&slide=2`);
  expect(await presentedSlideId(presentation)).not.toBeNull();
  const before = await presentedSlideId(presentation);

  // An edit on a slide nobody is looking at: it has to arrive, and it must not
  // move the presentation off the slide being talked about.
  await page.locator(SLIDE).first().click();
  await page.locator('.os-toolbar').getByRole('button', { name: 'Shape', exact: true }).click();

  await expect
    .poll(() => presentation.locator('.reveal .os-el').count(), { timeout: 10_000 })
    .toBeGreaterThan(0);
  expect(await presentedSlideId(presentation)).toBe(before);
});
