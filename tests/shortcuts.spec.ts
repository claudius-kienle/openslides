import { expect, test, type Page } from '@playwright/test';
import { address, newDeck, signIn } from './session.ts';

/**
 * A slide built without touching the mouse.
 *
 * The canvas had no keyboard path onto it at all: an element could be selected
 * by clicking it and no other way, a text box could be entered by double-click
 * and no other way, and the keys people press first — ⌘S, ⌘0, the arrows
 * between slides — either did nothing or handed the keystroke to the browser.
 * This is the whole path, in the order somebody would walk it.
 */

const CANVAS = '.os-canvas .os-stage--edit';
const EL = (id?: string) => `.os-canvas .os-el${id ? `[data-el-id="${id}"]` : ''}`;
const SLIDE = '.os-slides__item';

async function openEmptyEditor(page: Page): Promise<void> {
  await signIn(page, address('shortcuts'));
  await newDeck(page);
  await page.waitForSelector(CANVAS);
}

/** What the canvas actually holds, read back through the rendered document. */
async function textOf(page: Page, index = 0): Promise<string> {
  return (await page.locator(EL()).nth(index).innerText()).trim();
}

test('T makes a text box that is already waiting for the words', async ({ page }) => {
  await openEmptyEditor(page);

  await page.keyboard.press('t');
  await expect(page.locator(EL())).toHaveCount(1);
  // Open for typing, with the placeholder selected — so the first thing typed
  // replaces it rather than joining it.
  await expect(page.locator('.os-richtext')).toBeFocused();

  await page.keyboard.type('Round five');
  await page.keyboard.press('Escape');

  expect(await textOf(page)).toBe('Round five');
  await expect(page.locator('.os-richtext')).toHaveCount(0);
});

test('Enter opens the selected text box, Escape closes it', async ({ page }) => {
  await openEmptyEditor(page);
  await page.keyboard.press('t');
  await page.keyboard.type('First');
  await page.keyboard.press('Escape');

  await page.locator(EL()).first().click();
  await page.keyboard.press('Enter');
  await expect(page.locator('.os-richtext')).toBeFocused();

  await page.keyboard.type(' and second');
  await page.keyboard.press('Escape');
  expect(await textOf(page)).toBe('First and second');
});

test('Tab walks the elements on the slide', async ({ page }) => {
  await openEmptyEditor(page);
  await page.keyboard.press('s');
  await page.keyboard.press('t');
  await page.keyboard.press('Escape');

  const inspector = page.locator('.os-inspector .os-panel__header');
  // The text box was the last thing inserted, so it is the one selected.
  await expect(inspector).toHaveText('text');

  // Forwards from the top of the z-order wraps to the bottom of it.
  await page.keyboard.press('Tab');
  await expect(inspector).toHaveText('shape');
  await expect(page.locator('.moveable-control-box')).toBeVisible();

  await page.keyboard.press('Shift+Tab');
  await expect(inspector).toHaveText('text');
});

test('the arrows nudge a selection and move between slides without one', async ({ page }) => {
  await openEmptyEditor(page);
  await page.keyboard.press('s');
  await expect(page.locator(EL())).toHaveCount(1);

  const top = async (): Promise<number> =>
    page.locator(EL()).first().evaluate((node) => Number.parseFloat((node as HTMLElement).style.top));
  const before = await top();
  await page.keyboard.press('ArrowDown');
  expect(await top()).toBe(before + 1);

  // A second slide, and the same key with nothing selected.
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.locator(SLIDE)).toHaveCount(2);
  await expect(page.locator(`${SLIDE}.is-current`)).toHaveText(/2/);

  await page.keyboard.press('ArrowUp');
  await expect(page.locator(`${SLIDE}.is-current`)).toHaveText(/1/);
  await page.keyboard.press('ArrowDown');
  await expect(page.locator(`${SLIDE}.is-current`)).toHaveText(/2/);
});

test('⌘0 and ⌘± zoom the canvas', async ({ page }) => {
  await openEmptyEditor(page);
  const label = page.getByRole('button', { name: 'Zoom', exact: true });
  const fitted = await label.textContent();

  await page.keyboard.press('ControlOrMeta+Equal');
  await expect(label).not.toHaveText(fitted!);
  const zoomedIn = Number.parseInt((await label.textContent())!, 10);

  await page.keyboard.press('ControlOrMeta+Minus');
  expect(Number.parseInt((await label.textContent())!, 10)).toBeLessThan(zoomedIn);

  await page.keyboard.press('ControlOrMeta+0');
  await expect(label).toHaveText(fitted!);
});

test('zoomed in past fit, the canvas scrolls rather than clipping the slide', async ({ page }) => {
  await openEmptyEditor(page);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+Equal');

  const canvas = page.locator('.os-canvas');
  const overflow = await canvas.evaluate((node) => ({
    scrollable: node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight,
    reachable: (() => {
      node.scrollTop = node.scrollHeight;
      return node.scrollTop > 0;
    })(),
  }));

  expect(overflow.scrollable).toBe(true);
  expect(overflow.reachable).toBe(true);
});

test('⌘S says what there is to say instead of opening a file dialog', async ({ page }) => {
  await openEmptyEditor(page);
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('.os-toolbar__note')).toHaveText(/saved/i);
});

test('⌘B outside a text box bolds the whole box', async ({ page }) => {
  await openEmptyEditor(page);
  await page.keyboard.press('t');
  await page.keyboard.type('Heavy');
  await page.keyboard.press('Escape');

  await page.locator(EL()).first().click();
  await page.keyboard.press('ControlOrMeta+b');

  await expect
    .poll(() =>
      page
        .locator(`${EL()} .os-el__inner`)
        .first()
        .evaluate((node) => getComputedStyle(node as HTMLElement).fontWeight),
    )
    .toBe('700');
});

test('double-clicking empty slide starts a text box there', async ({ page }) => {
  await openEmptyEditor(page);

  const stage = page.locator(CANVAS);
  const box = await stage.boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.dblclick(box.x + box.width * 0.25, box.y + box.height * 0.25);

  await expect(page.locator(EL())).toHaveCount(1);
  await expect(page.locator('.os-richtext')).toBeFocused();

  await page.keyboard.type('Over here');
  await page.keyboard.press('Escape');

  // Under the pointer, not in the middle of the slide.
  const left = await page
    .locator(EL())
    .first()
    .evaluate((node) => Number.parseFloat((node as HTMLElement).style.left));
  expect(left).toBeLessThan(1280 / 2 - 100);
});

test('what is copied in one window can be pasted in another', async ({ page, context }) => {
  await openEmptyEditor(page);
  await page.keyboard.press('s');
  await page.keyboard.press('Escape');
  await page.locator(EL()).first().click();
  await page.keyboard.press('ControlOrMeta+c');

  // A second window on a deck of its own: the payload has to travel through the
  // system clipboard, which is the half that never worked.
  const second = await context.newPage();
  await newDeck(second);
  await second.waitForSelector(CANVAS);
  await expect(second.locator(EL())).toHaveCount(0);

  await second.locator(CANVAS).click({ position: { x: 8, y: 8 } });
  await second.keyboard.press('ControlOrMeta+v');
  await expect(second.locator(EL())).toHaveCount(1);
});

test('text copied from outside the editor arrives as a text box', async ({ page, context }) => {
  await openEmptyEditor(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(() => navigator.clipboard.writeText('Pasted from somewhere else'));

  await page.locator(CANVAS).click({ position: { x: 8, y: 8 } });
  await page.keyboard.press('ControlOrMeta+v');

  await expect(page.locator(EL())).toHaveCount(1);
  expect(await textOf(page)).toBe('Pasted from somewhere else');
});
