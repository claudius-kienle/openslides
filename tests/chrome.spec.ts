import { expect, test, type Page } from '@playwright/test';
import { address, newDeck, signIn } from './session.ts';

/**
 * The chrome, tested as what it is: the part of the editor that has to teach
 * itself.
 *
 * Everything here was reachable before — bold has been ⌘B since round 2, an
 * empty slide has always accepted an insert, every shortcut was in the command
 * table. None of it was *findable*, which for someone opening the editor for the
 * first time is the same as absent. These tests pin the discoverable paths, so a
 * later refactor cannot quietly return them to keyboard-only.
 */

const CANVAS = '.os-canvas .os-stage--edit';
const EL = (id?: string) => `.os-canvas .os-el${id ? `[data-el-id="${id}"]` : ''}`;
const FORMATBAR = '.os-formatbar';

async function openEmptyEditor(page: Page): Promise<void> {
  await signIn(page, address('chrome'));
  await newDeck(page);
}

test('an empty slide offers a way to fill it', async ({ page }) => {
  await openEmptyEditor(page);

  const hint = page.locator('.os-empty-slide');
  await expect(hint).toBeVisible();

  await hint.getByRole('button', { name: 'Text box' }).click();

  await expect(page.locator(EL())).toHaveCount(1);
  // The hint is a property of the slide being empty, not a dismissible banner.
  await expect(hint).toHaveCount(0);
});

test('the formatting bar bolds text, and the document keeps it', async ({ page }) => {
  await openEmptyEditor(page);
  await page.locator('.os-toolbar').getByRole('button', { name: 'Text', exact: true }).click();
  const element = page.locator(EL()).first();

  await element.dblclick();
  await expect(page.locator('.os-canvas .ProseMirror')).toBeVisible();
  // The placeholder text goes first, so what is asserted is what was typed.
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Bold me');
  await page.keyboard.press('ControlOrMeta+a');

  const bold = page.locator(FORMATBAR).getByRole('button', { name: 'Bold' });
  await expect(bold).not.toHaveAttribute('data-active', /.*/);
  await bold.click();
  await expect(bold).toHaveAttribute('data-active', '');

  await page.keyboard.press('Escape');
  await expect(element.locator('strong')).toHaveText('Bold me');
});

/**
 * TipTap's StarterKit appends a trailing paragraph so there is always somewhere
 * to click. Bound to a CRDT that paragraph is *written to the document*, where
 * it reaches the presentation — and because a text box is vertically centred, an
 * invisible extra line shifts the words upwards the instant you double-click
 * them. It is off; this is what proves it stays off.
 */
test('editing text leaves nothing extra in the document', async ({ page }) => {
  await openEmptyEditor(page);
  await page.locator('.os-toolbar').getByRole('button', { name: 'Text', exact: true }).click();
  const element = page.locator(EL()).first();

  const before = await element.locator('.os-el__inner').boundingBox();

  await element.dblclick();
  await expect(page.locator('.os-canvas .ProseMirror')).toBeVisible();
  const during = await page.locator('.os-canvas .ProseMirror').boundingBox();
  // Entering edit mode must not move the words under the caret.
  expect(during?.y).toBeCloseTo(before?.y ?? 0, 0);

  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Just this');
  await page.keyboard.press('Escape');

  await expect(element.locator('.os-el__inner')).toHaveText('Just this');
  expect(await element.locator('.os-el__inner').innerHTML()).toBe('<p>Just this</p>');
});

test('the formatting bar follows the selection', async ({ page }) => {
  await openEmptyEditor(page);

  // Nothing selected: the bar says what to do rather than going blank.
  await expect(page.locator(FORMATBAR)).toContainText('Click an element');

  await page.locator('.os-toolbar').getByRole('button', { name: 'Shape', exact: true }).click();
  await expect(page.locator(FORMATBAR)).toContainText('Fill');
  await expect(page.locator(FORMATBAR).getByRole('button', { name: 'Duplicate' })).toBeVisible();
});

test('every shortcut is one keystroke away', async ({ page }) => {
  await openEmptyEditor(page);

  await page.keyboard.press('?');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // Generated from the command table, so a real binding proves the wiring.
  await expect(dialog).toContainText('Duplicate');
  await expect(dialog).toContainText('New slide');

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('the header presents the deck it is editing', async ({ page }) => {
  await signIn(page, address('chrome'));
  const deckId = await newDeck(page);

  const present = page.getByRole('link', { name: 'Present' });
  await expect(present).toHaveAttribute('href', `#/present?id=${deckId}`);

  // Renaming writes to the document, so it survives a reload.
  const title = page.getByLabel('Deck title');
  await title.fill('Quarterly review');
  await title.blur();
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.getByLabel('Deck title')).toHaveValue('Quarterly review');

  // And to the library, which lists the server's copy of the name.
  await page.goto('/#/decks');
  await expect(page.getByText('Quarterly review')).toBeVisible();
});
