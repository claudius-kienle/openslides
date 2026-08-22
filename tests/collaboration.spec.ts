import { expect, test, type Browser, type Page } from '@playwright/test';
import { address, newDeck, openDeck, signIn, signedInPage } from './session.ts';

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

/**
 * Two signed-in browsers on one shared deck.
 *
 * The deck is created through the API before either client opens it, which
 * settles the race this file used to describe: when a room could be conjured by
 * whoever arrived first, two clients reaching an empty one at the same instant
 * would both seed it and the room ended up with two decks. A deck now exists
 * before anybody joins, and the second client only ever receives it.
 */
async function pair(browser: Browser): Promise<{ alice: Page; bob: Page; deckId: string }> {
  const alice = await signedInPage(browser, 'alice');
  const bob = await signedInPage(browser, 'bob');

  const deckId = await newDeck(alice, { seed: 'example' });
  const shared = await alice.request.post(`/api/decks/${deckId}/members`, {
    data: { email: address('bob'), role: 'editor' },
  });
  if (!shared.ok()) throw new Error(`could not share the deck: ${shared.status()}`);

  await openDeck(bob, deckId);
  return { alice, bob, deckId };
}

async function close(...pages: Page[]): Promise<void> {
  for (const page of pages) await page.context().close();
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

/** The first element both clients agree exists — the example deck's. */
async function sharedElement(a: Page, b: Page): Promise<string> {
  const id = await a.locator(EL()).first().getAttribute('data-el-id');
  if (!id) throw new Error('no elements in the shared deck');
  await expect(b.locator(EL(id))).toBeVisible();
  return id;
}

/**
 * The bug this asserts against is the reason two machines could not collaborate
 * at all: the socket's address was a constant naming `127.0.0.1`, which is the
 * right machine only when it is the same machine. Everyone else's browser dialled
 * its own laptop, failed, and went on editing a private copy of a shared deck
 * with nothing on screen to say so.
 *
 * So the rule is that the socket follows the page, and this is where it is
 * checked — on the address the browser was actually pointed at, whatever that is.
 */
test('the document socket is opened on the origin the page came from', async ({ browser, baseURL }) => {
  const page = await browser.newContext().then((context) => context.newPage());
  const sockets: string[] = [];
  page.on('websocket', (socket) => sockets.push(socket.url()));

  await signIn(page, address('samantha'));
  await newDeck(page);

  const host = new URL(baseURL!).host;
  await expect.poll(() => sockets.some((url) => url.startsWith(`ws://${host}/collab`))).toBe(true);
  // …and nothing dials anywhere else. Vite's own reload socket is on this host
  // too; a socket to another host is the bug, whatever it is for.
  expect(sockets.filter((url) => new URL(url).host !== host)).toEqual([]);

  await close(page);
});

test('an edit in one browser appears in the other', async ({ browser }) => {
  const { alice: a, bob: b } = await pair(browser);
  const id = await sharedElement(a, b);

  await select(a, id);
  await setField(a, 'X', 412);

  await expect.poll(() => left(b, id)).toBe(412);

  await close(a, b);
});

test('each browser sees the other as a peer and shows its selection', async ({ browser }) => {
  const { alice: a, bob: b } = await pair(browser);
  const id = await sharedElement(a, b);

  // One avatar each: the row shows peers, never yourself.
  await expect(a.locator('.os-presence__avatar')).toHaveCount(1);
  await expect(b.locator('.os-presence__avatar')).toHaveCount(1);

  await select(a, id);

  // Alice's selection is drawn on Bob's canvas, and it is drawn as presence
  // rather than as a selection — Bob's own selection is still empty.
  await expect(b.locator('.os-remote-selection')).toHaveCount(1);
  await expect(b.locator(INSPECTOR_TITLE)).toHaveText('Slide');

  await close(a, b);
});

test('an offline edit and a concurrent one both survive the reconnect', async ({ browser }) => {
  const { alice: a, bob: b } = await pair(browser);

  // Two elements, so each client edits its own and neither result can be
  // explained by one write happening to win.
  const ids = await a.locator(EL()).evaluateAll((nodes) =>
    nodes.slice(0, 2).map((node) => (node as HTMLElement).dataset.elId ?? ''),
  );
  const [first, second] = ids;
  if (!first || !second) throw new Error('the example deck needs two elements for this test');
  await expect(b.locator(EL(second))).toBeVisible();

  await a.context().setOffline(true);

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

  await a.context().setOffline(false);

  // Neither edit was lost, and both clients agree.
  await expect.poll(() => left(a, first), { timeout: 30_000 }).toBe(111);
  await expect.poll(() => left(a, second), { timeout: 30_000 }).toBe(222);
  await expect.poll(() => left(b, first), { timeout: 30_000 }).toBe(111);
  await expect.poll(() => left(b, second), { timeout: 30_000 }).toBe(222);

  await close(a, b);
});

test('two people typing in one text box keep both their words', async ({ browser }) => {
  const { alice: a, bob: b } = await pair(browser);

  // The example deck's first text element, which both clients can see.
  const id = await a.locator(`${EL()}:has(.os-text)`).first().getAttribute('data-el-id');
  if (!id) throw new Error('the example deck needs a text element for this test');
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

  await close(a, b);
});
