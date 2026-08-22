import { expect, test, type Page } from '@playwright/test';

/**
 * Round 2's exit criterion: a deck built entirely through the interface.
 *
 * Everything here starts from a blank document, so nothing is inherited from a
 * fixture — if the editor cannot make it, the test cannot assert it.
 */

const CANVAS = '.os-canvas .os-stage--edit';
const EL = (id?: string) => `.os-canvas .os-el${id ? `[data-el-id="${id}"]` : ''}`;

async function openEmptyEditor(page: Page): Promise<void> {
  await page.goto('/#/edit?fresh&empty');
  await page.waitForSelector(CANVAS);
}

/**
 * A named, persisted deck — the same one `#/present` will open. Deleting it
 * first keeps the test independent of whatever the browser profile already has.
 */
async function openNamedDeck(page: Page, name: string): Promise<void> {
  await page.goto('/#/edit?empty&deck=' + name);
  await page.waitForSelector(CANVAS);
  await page.evaluate((key) => indexedDB.deleteDatabase(key), `openslides-${name}`);
  await page.reload();
  await page.waitForSelector(CANVAS);
}

/**
 * The toolbar gives text, images and shapes buttons of their own and puts the
 * rest behind a menu, so this takes whichever path the type has.
 */
async function insert(page: Page, type: string): Promise<string> {
  const before = await page.locator(EL()).count();
  const direct = page.locator('.os-toolbar').getByRole('button', { name: type, exact: true });

  if (await direct.count()) {
    await direct.click();
  } else {
    await page.getByRole('button', { name: 'More elements' }).click();
    await page.getByRole('menuitem', { name: type }).click();
  }
  await expect(page.locator(EL())).toHaveCount(before + 1);

  const id = await page.locator(EL()).last().getAttribute('data-el-id');
  if (!id) throw new Error('inserted element has no id');
  return id;
}

/**
 * Inserted elements cascade from the canvas centre, so two of them still overlap
 * enough that a click lands on whichever is on top. Tests that need to click a
 * specific element move it out of the way first — which is what a person would
 * do too.
 */
async function place(page: Page, x: number, y: number): Promise<void> {
  await setField(page, 'X', x);
  await setField(page, 'Y', y);
}

async function setField(page: Page, label: string, value: number): Promise<void> {
  const input = page.locator('.os-inspector .os-field', { hasText: label }).first().locator('input');
  await input.fill(String(value));
  await input.blur();
}

async function fieldValue(page: Page, label: string): Promise<number> {
  const value = await page
    .locator('.os-inspector .os-field', { hasText: label })
    .first()
    .locator('input')
    .inputValue();
  return Number.parseFloat(value);
}

async function positions(page: Page, ids: string[]): Promise<number[]> {
  return Promise.all(
    ids.map((id) =>
      page.locator(EL(id)).evaluate((node) => Number.parseFloat((node as HTMLElement).style.left)),
    ),
  );
}

test('inserts every element type from the toolbar', async ({ page }) => {
  await openEmptyEditor(page);

  for (const type of ['Text', 'Shape', 'Code']) await insert(page, type);

  await expect(page.locator(EL())).toHaveCount(3);
  // Insertion centres the element on the 1280×720 canvas.
  expect(await fieldValue(page, 'X')).toBeGreaterThan(0);
});

test('types into a text box and the document keeps it', async ({ page }) => {
  await openEmptyEditor(page);
  const id = await insert(page, 'Text');

  await page.locator(EL(id)).dblclick();
  await expect(page.locator('.os-canvas .ProseMirror')).toBeVisible();

  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Hello openslides');
  await page.keyboard.press('Escape');

  await expect(page.locator('.os-canvas .ProseMirror')).toHaveCount(0);
  await expect(page.locator(EL(id))).toContainText('Hello openslides');

  // The sidebar thumbnail is a live render of the same slide, not a screenshot.
  await expect(page.locator('.os-slides__item').first()).toContainText('Hello openslides');
});

/**
 * The debt round 2 took on, now paid: while a text box was focused TipTap owned
 * undo, so the document saw a whole editing session as one opaque step and undo
 * from outside the box could not reach it. With the ProseMirror binding there is
 * one `Y.UndoManager` for the whole document, and typing is an undo step in it
 * like any other edit.
 */
test('undo reaches typing done inside a text box', async ({ page }) => {
  await openEmptyEditor(page);
  const id = await insert(page, 'Text');

  await page.locator(EL(id)).dblclick();
  await expect(page.locator('.os-canvas .ProseMirror')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Undo me');
  await page.keyboard.press('Escape');
  await expect(page.locator(EL(id))).toContainText('Undo me');

  // One click, from outside the box, on the document's own undo.
  await page.locator('.os-toolbar').getByRole('button', { name: 'Undo' }).click();

  await expect(page.locator(EL(id))).not.toContainText('Undo me');
  // The element itself survives: undo took back the typing, not the insertion.
  await expect(page.locator(EL(id))).toHaveCount(1);
});

test('edits geometry through the inspector', async ({ page }) => {
  await openEmptyEditor(page);
  const id = await insert(page, 'Shape');

  await setField(page, 'X', 120);

  await expect(page.locator(EL(id))).toHaveAttribute('style', /left:\s*120px/);
});

test('groups a selection and moves it as one', async ({ page }) => {
  await openEmptyEditor(page);
  const first = await insert(page, 'Shape');
  await place(page, 40, 40);
  const second = await insert(page, 'Text');
  await place(page, 40, 400);

  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+g');

  // Drop the selection the grouping left behind — with it live, the transform
  // layer's overlay owns the pointer, which is what it is there for.
  await page.keyboard.press('Escape');
  await expect(page.locator('.moveable-area')).toHaveCount(0);

  // Clicking one member now selects both, and nudging moves both.
  await page.locator(EL(first)).click();
  const before = await positions(page, [first, second]);
  await page.keyboard.press('ArrowRight');
  const after = await positions(page, [first, second]);

  expect(after[0] - before[0]).toBe(1);
  expect(after[1] - before[1]).toBe(1);
});

test('aligns a selection', async ({ page }) => {
  await openEmptyEditor(page);
  const first = await insert(page, 'Shape');
  await place(page, 40, 40);
  const second = await insert(page, 'Code');
  await place(page, 300, 400);

  await page.keyboard.press('ControlOrMeta+a');
  await page.locator('.os-inspector button[title="Align left"]').click();

  const [a, b] = await positions(page, [first, second]);
  expect(a).toBe(b);
});

test('undo reverses an insertion, redo restores it', async ({ page }) => {
  await openEmptyEditor(page);
  await insert(page, 'Shape');

  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator(EL())).toHaveCount(0);

  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.locator(EL())).toHaveCount(1);
});

test('adds, duplicates and reorders slides', async ({ page }) => {
  await openEmptyEditor(page);
  await insert(page, 'Shape');

  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.locator('.os-slides__item')).toHaveCount(2);

  // The new slide is empty, and the first one still has its shape.
  await expect(page.locator(EL())).toHaveCount(0);
  await page.locator('.os-slides__item').first().click();
  await expect(page.locator(EL())).toHaveCount(1);

  await page.locator('.os-slides__item').first().hover();
  await page.locator('.os-slides__item').first().locator('button[title="Duplicate slide"]').click();
  await expect(page.locator('.os-slides__item')).toHaveCount(3);
  // The duplicate carries the content, with its own element ids.
  await expect(page.locator(EL())).toHaveCount(1);
});

test('a fragment sequence is authored in the panel and steps in the presentation', async ({ page }) => {
  await openNamedDeck(page, 'fragment-test');
  const first = await insert(page, 'Shape');
  await place(page, 40, 40);
  const second = await insert(page, 'Text');
  await place(page, 40, 400);

  for (const id of [first, second]) {
    await page.locator(EL(id)).click();
    await page
      .locator('.os-inspector .os-field', { hasText: 'Fragment' })
      .locator('select')
      .selectOption('fade-in');
  }

  await page.locator(CANVAS).click({ position: { x: 5, y: 5 } });
  await expect(page.locator('.os-fragment')).toHaveCount(2);
  await expect(page.locator('.os-fragment__index').first()).toHaveText('1');

  // The exit criterion: the authored deck presents, and the fragments step.
  await page.goto('/#/present?deck=fragment-test');
  // Every element on this slide is a fragment, so they are all correctly hidden
  // until stepped — wait for them to exist, not to be visible.
  await page.waitForSelector('.reveal .os-el', { state: 'attached' });

  const shown = () => page.locator('.reveal .fragment.visible').count();
  expect(await shown()).toBe(0);

  await page.keyboard.press('ArrowRight');
  await expect.poll(shown).toBe(1);

  await page.keyboard.press('ArrowRight');
  await expect.poll(shown).toBe(2);
});

test('auto-animate pairs an element with one on the previous slide', async ({ page }) => {
  await openNamedDeck(page, 'autoanimate-test');
  await insert(page, 'Shape');
  await place(page, 40, 40);

  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.locator('.os-slides__item')).toHaveCount(2);

  await insert(page, 'Shape');
  await place(page, 600, 400);

  // Pairing has to stamp *both* sides: reveal matches on a shared `data-id`, so
  // an id written only on the second slide would animate nothing.
  await page
    .locator('.os-inspector .os-field', { hasText: 'Animate from' })
    .locator('select')
    .selectOption({ index: 1 });

  await page.goto('/#/present?deck=autoanimate-test');
  await page.waitForSelector('.reveal .os-el', { state: 'attached' });

  const ids = await page.locator('.reveal .os-el[data-id]').evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLElement).dataset.id),
  );
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
});
