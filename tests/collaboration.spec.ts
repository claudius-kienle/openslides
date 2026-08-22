import { expect, test, type BrowserContext, type Page } from '@playwright/test';

/**
 * Round 3's exit criterion: two browsers, one deck.
 *
 * These are two real contexts against a real `apps/collab` — separate storage,
 * separate sockets, separate identities — because the failures this round can
 * produce are failures *between* clients, and a single page cannot have them.
 *
 * The last test is the one that matters most: it takes a client offline, edits
 * on both sides, and reconnects. Local-first means neither edit may be lost, and
 * a bug there is invisible until someone loses an afternoon of work.
 */

const CANVAS = '.os-canvas .os-stage--edit';
const EL = (id?: string) => `.os-canvas .os-el${id ? `[data-el-id="${id}"]` : ''}`;

/** A fresh room per test, so runs never inherit each other's document. */
function room(): string {
  return `e2e-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Opens the editor in a collaboration room. `fresh` keeps IndexedDB out of it:
 * the document each client sees comes from the server, which is what is being
 * tested.
 *
 * The first client to arrive in an empty room seeds the deck, so clients join in
 * sequence and each waits until it can see the deck. Two clients seeding the same
 * empty room at the same instant would both be right and the room would end up
 * with two decks — a race the server will settle in round 4, when a deck is
 * created before anyone opens it.
 */
async function join(context: BrowserContext, name: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`/#/edit?fresh&collab=${name}`);
  await page.waitForSelector(CANVAS);
  await expect(page.locator('.os-presence[data-status="connected"]')).toBeVisible();
  await expect(page.locator(EL()).first()).toBeVisible({ timeout: 30_000 });
  return page;
}

/**
 * Clicks an element and waits for the selection to register. The inspector's
 * header is the readable proof: it says "Slide" with nothing selected and names
 * the element's type otherwise.
 */
const INSPECTOR_TITLE = '.os-inspector .os-panel__header';

async function select(page: Page, id: string): Promise<void> {
  await page.locator(EL(id)).click();
  await expect(page.locator(INSPECTOR_TITLE)).not.toHaveText('Slide');
}

async function setField(page: Page, label: string, value: number): Promise<void> {
  const input = page.locator('.os-inspector .os-field', { hasText: label }).first().locator('input');
  await input.fill(String(value));
  await input.blur();
}

async function left(page: Page, id: string): Promise<number> {
  return page
    .locator(EL(id))
    .evaluate((node) => Number.parseFloat((node as HTMLElement).style.left));
}

/** The first element both clients agree exists — the fixture's, seeded once. */
async function sharedElement(a: Page, b: Page): Promise<string> {
  const id = await a.locator(EL()).first().getAttribute('data-el-id');
  if (!id) throw new Error('no elements in the shared deck');
  await expect(b.locator(EL(id))).toBeVisible();
  return id;
}

test('an edit in one browser appears in the other', async ({ browser }) => {
  const name = room();
  const alice = await browser.newContext();
  const bob = await browser.newContext();

  const a = await join(alice, name);
  const b = await join(bob, name);
  const id = await sharedElement(a, b);

  await select(a, id);
  await setField(a, 'X', 412);

  await expect.poll(() => left(b, id)).toBe(412);

  await alice.close();
  await bob.close();
});

test('each browser sees the other as a peer and shows its selection', async ({ browser }) => {
  const name = room();
  const alice = await browser.newContext();
  const bob = await browser.newContext();

  const a = await join(alice, name);
  const b = await join(bob, name);
  const id = await sharedElement(a, b);

  // One avatar each: the row shows peers, never yourself.
  await expect(a.locator('.os-presence__avatar')).toHaveCount(1);
  await expect(b.locator('.os-presence__avatar')).toHaveCount(1);

  await select(a, id);

  // Alice's selection is drawn on Bob's canvas, and it is drawn as presence
  // rather than as a selection — Bob's own selection is still empty.
  await expect(b.locator('.os-remote-selection')).toHaveCount(1);
  await expect(b.locator(INSPECTOR_TITLE)).toHaveText('Slide');

  await alice.close();
  await bob.close();
});

test('an offline edit and a concurrent one both survive the reconnect', async ({ browser }) => {
  const name = room();
  const alice = await browser.newContext();
  const bob = await browser.newContext();

  const a = await join(alice, name);
  const b = await join(bob, name);

  // Two elements, so each client edits its own and neither result can be
  // explained by one write happening to win.
  const ids = await a.locator(EL()).evaluateAll((nodes) =>
    nodes.slice(0, 2).map((node) => (node as HTMLElement).dataset.elId ?? ''),
  );
  const [first, second] = ids;
  if (!first || !second) throw new Error('the fixture needs two elements for this test');
  await expect(b.locator(EL(second))).toBeVisible();

  await alice.setOffline(true);

  // Note what is *not* asserted here: that Alice's connection indicator has gone
  // amber. A silently cut socket produces no event, so the provider only notices
  // when nothing has arrived for its `messageReconnectTimeout` — up to thirty
  // seconds later. That is the library's behaviour and a real (if minor) product
  // wart; what this test is for is the documents, so it checks those instead.

  // Both keep editing: the offline client is a working editor, not a frozen one.
  await select(a, first);
  await setField(a, 'X', 111);
  await select(b, second);
  await setField(b, 'X', 222);

  // Bob's change cannot have reached Alice yet — that is what "offline" means,
  // and asserting it keeps the test honest about what the reconnect proves.
  expect(await left(a, second)).not.toBe(222);

  await alice.setOffline(false);

  // Neither edit was lost, and both clients agree.
  await expect.poll(() => left(a, first), { timeout: 30_000 }).toBe(111);
  await expect.poll(() => left(a, second), { timeout: 30_000 }).toBe(222);
  await expect.poll(() => left(b, first), { timeout: 30_000 }).toBe(111);
  await expect.poll(() => left(b, second), { timeout: 30_000 }).toBe(222);

  await alice.close();
  await bob.close();
});

test('two people typing in one text box keep both their words', async ({ browser }) => {
  const name = room();
  const alice = await browser.newContext();
  const bob = await browser.newContext();

  const a = await join(alice, name);
  const b = await join(bob, name);

  // The fixture's first text element, which both clients can see.
  const id = await a.locator(`${EL()}:has(.os-text)`).first().getAttribute('data-el-id');
  if (!id) throw new Error('the fixture needs a text element for this test');
  await expect(b.locator(EL(id))).toBeVisible();

  // Each puts their own paragraph in, at opposite ends of the document. Under
  // the old string round-trip the second writer's setHTML would have replaced
  // the first writer's paragraph wholesale; with the shared fragment, both
  // insertions are merged.
  await a.locator(EL(id)).dblclick();
  await expect(a.locator('.os-canvas .ProseMirror')).toBeVisible();
  await a.keyboard.press('ControlOrMeta+Home');
  await a.keyboard.type('ALICE ');
  await a.keyboard.press('Escape');

  await expect.poll(() => b.locator(EL(id)).innerText()).toContain('ALICE');

  await b.locator(EL(id)).dblclick();
  await expect(b.locator('.os-canvas .ProseMirror')).toBeVisible();
  await b.keyboard.press('ControlOrMeta+End');
  await b.keyboard.type(' BOB');
  await b.keyboard.press('Escape');

  for (const page of [a, b]) {
    await expect.poll(() => page.locator(EL(id)).innerText()).toContain('ALICE');
    await expect.poll(() => page.locator(EL(id)).innerText()).toContain('BOB');
  }

  await alice.close();
  await bob.close();
});
