import { expect, test, type Page } from '@playwright/test';
import { address, newDeck, signIn } from './session.ts';

/**
 * The `DeckStore` contract as the editor exercises it: a gesture writes the
 * document, and one gesture is exactly one undo step.
 *
 * These assertions read positions out of the DOM, which is the model's own
 * output — the canvas draws elements from `left`/`top`, never from a transform
 * the drag library wrote — so they fail if a gesture only moved pixels.
 */

// Scoped to the canvas: the slide sidebar renders the same elements as live
// thumbnails, so an unscoped selector matches several nodes.
const TITLE = '.os-canvas [data-el-id="el_title"]';
const SUBTITLE = '.os-canvas [data-el-id="el_sub"]';

/** The example deck, which is where `el_title` and `el_sub` come from. */
async function openEditor(page: Page): Promise<void> {
  await signIn(page, address('editor'));
  await newDeck(page, { seed: 'example' });
  await page.waitForSelector(TITLE);
}

async function boxOf(page: Page, selector: string): Promise<{ left: number; top: number; width: number; height: number }> {
  return page.locator(selector).evaluate((node) => ({
    left: Number.parseFloat((node as HTMLElement).style.left),
    top: Number.parseFloat((node as HTMLElement).style.top),
    width: Number.parseFloat((node as HTMLElement).style.width),
    height: Number.parseFloat((node as HTMLElement).style.height),
  }));
}

async function dragBy(page: Page, selector: string, dx: number, dy: number): Promise<void> {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`no bounding box for ${selector}`);
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  // Several steps: a single jump can be swallowed as a click.
  for (let step = 1; step <= 5; step++) {
    await page.mouse.move(from.x + (dx * step) / 5, from.y + (dy * step) / 5);
  }
  await page.mouse.up();
}

test('clicking an element selects it', async ({ page }) => {
  await openEditor(page);
  await page.locator(TITLE).click();
  await expect(page.locator('.moveable-control-box')).toBeVisible();
});

test('dragging writes logical coordinates to the document', async ({ page }) => {
  await openEditor(page);
  const before = await boxOf(page, TITLE);

  await page.locator(TITLE).click();
  await dragBy(page, TITLE, 120, 60);

  const after = await boxOf(page, TITLE);
  // The canvas is scaled to fit, so a 120px screen drag is fewer logical pixels;
  // what matters is that the model moved in the same direction and stayed put in
  // the other axis' units.
  expect(after.left).toBeGreaterThan(before.left);
  expect(after.top).toBeGreaterThan(before.top);
  expect(after.width).toBe(before.width);
  expect(after.height).toBe(before.height);
});

test('one drag is one undo step', async ({ page }) => {
  await openEditor(page);
  const before = await boxOf(page, TITLE);

  await page.locator(TITLE).click();
  await dragBy(page, TITLE, 140, 80);
  const moved = await boxOf(page, TITLE);
  expect(moved.left).not.toBe(before.left);

  await page.locator('.os-toolbar').getByRole('button', { name: 'Undo' }).click();

  const restored = await boxOf(page, TITLE);
  expect(restored.left).toBeCloseTo(before.left, 5);
  expect(restored.top).toBeCloseTo(before.top, 5);
});

test('a marquee selects several elements and they transform as a group', async ({ page }) => {
  await openEditor(page);
  const stage = await page.locator('.os-canvas .os-stage--edit').boundingBox();
  if (!stage) throw new Error('no stage');

  const before = { title: await boxOf(page, TITLE), sub: await boxOf(page, SUBTITLE) };

  // Sweep the upper-left quadrant, which covers the title and the subtitle.
  await page.mouse.move(stage.x + 4, stage.y + 4);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width * 0.6, stage.y + stage.height * 0.55, { steps: 8 });
  await page.mouse.up();

  // A group selection renders a control box per member plus one for the group.
  await expect(page.locator('.moveable-control-box').first()).toBeVisible();
  expect(await page.locator('.moveable-control-box').count()).toBeGreaterThan(1);

  await dragBy(page, TITLE, 60, 40);

  const after = { title: await boxOf(page, TITLE), sub: await boxOf(page, SUBTITLE) };
  expect(after.title.left, 'title moved').toBeGreaterThan(before.title.left);
  expect(after.sub.left, 'subtitle moved with it').toBeGreaterThan(before.sub.left);
  // A group drag translates every member by the same amount.
  expect(after.title.left - before.title.left).toBeCloseTo(after.sub.left - before.sub.left, 3);
});

/**
 * The document is written in two places at once now — this browser's IndexedDB
 * and the server — and a reload has to find the same deck either way. It is the
 * cheapest possible check that an edit is being persisted at all rather than
 * held in memory until the tab closes.
 */
test('the deck survives a reload', async ({ page }) => {
  await openEditor(page);

  const before = await boxOf(page, TITLE);
  await page.locator(TITLE).click();
  await dragBy(page, TITLE, 100, 40);
  const moved = await boxOf(page, TITLE);
  expect(moved.left).not.toBe(before.left);

  // IndexedDB writes are asynchronous; give the provider a moment to flush.
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForSelector(TITLE);
  const restored = await boxOf(page, TITLE);
  expect(restored.left).toBeCloseTo(moved.left, 5);
});
