import { expect, test, type Page } from '@playwright/test';
import { address, lastMailTo, newDeck, signedInPage, signIn } from './session.ts';

/**
 * Round 4's exit criterion: a deck that belongs to someone.
 *
 * Two accounts, one deck, and the three answers a sharing model has to get
 * right — the owner may write, the person they invited may only watch, and
 * everybody else is not told the deck exists.
 *
 * Nothing here stubs the server: accounts are created through the real
 * magic-link flow, the link is read out of the mail spool the development
 * mailer writes, and the socket is opened with a real ticket.
 */

const CANVAS = '.os-canvas .os-stage--edit';
const EL = '.os-canvas .os-el';

/** A deck with one text element saying `text`, created through the interface. */
async function createDeckSaying(page: Page, text: string, title = 'Shared deck'): Promise<string> {
  const deckId = await newDeck(page, { title });

  await page.locator('.os-toolbar').getByRole('button', { name: 'Text', exact: true }).click();
  await expect(page.locator(EL)).toHaveCount(1);
  await page.locator(EL).first().dblclick();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
  await expect(page.locator(EL).first()).toContainText(text);

  return deckId;
}

async function share(page: Page, email: string, access: 'Can view' | 'Can edit'): Promise<void> {
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByPlaceholder('colleague@example.com').fill(email);
  await page.locator('form').getByLabel('Access level').selectOption(access);
  await page.getByRole('button', { name: 'Share', exact: true }).last().click();
  await expect(page.getByText(/has access|waiting for them/)).toBeVisible();
  // Both paths say a message went out, because both send one.
  await expect(page.getByText('We emailed them a link.')).toBeVisible();
  await page.keyboard.press('Escape');
}

test('a deck belongs to its owner, who decides who else may read or write it', async ({ browser }) => {
  const owner = await signedInPage(browser, 'owner');
  const guest = await signedInPage(browser, 'guest');
  const stranger = await signedInPage(browser, 'stranger');

  // --- the owner writes -----------------------------------------------------
  const deckId = await createDeckSaying(owner, 'Ours to edit');

  // --- an invitation to somebody who already has an account -----------------
  await share(owner, address('guest'), 'Can view');

  // Sharing tells the person it was shared with. Without this the invitation
  // sits in a table until they happen to visit.
  await expect
    .poll(() => lastMailTo(address('guest'))?.subject ?? '', { timeout: 10_000 })
    .toContain('shared "Shared deck" with you');
  expect(lastMailTo(address('guest'))?.text).toContain(`#/edit?id=${deckId}`);

  await guest.reload();
  await expect(guest.getByText('Shared deck')).toBeVisible();

  // --- the guest reads, live ------------------------------------------------
  await guest.goto(`/#/edit?id=${deckId}`);
  await guest.waitForSelector(CANVAS);
  await expect(guest.locator(EL).first()).toContainText('Ours to edit');
  await expect(guest.getByText('View only')).toBeVisible();

  // An edit made now, with both windows open, arrives without a reload.
  await owner.locator(EL).first().dblclick();
  await owner.keyboard.press('ControlOrMeta+a');
  await owner.keyboard.type('Edited while you watch');
  await owner.keyboard.press('Escape');
  await expect(guest.locator(EL).first()).toContainText('Edited while you watch', { timeout: 10_000 });

  // --- and cannot write -----------------------------------------------------
  // Nothing that changes the document is even offered.
  await expect(guest.locator('.os-toolbar').getByRole('button', { name: 'Text', exact: true })).toHaveCount(0);
  await expect(guest.getByRole('button', { name: 'New slide' })).toHaveCount(0);

  // Not merely hidden controls: the surface itself refuses.
  await guest.locator(EL).first().dblclick();
  await expect(guest.locator('.os-canvas .ProseMirror')).toHaveCount(0);
  await guest.keyboard.type('vandalism');
  await guest.reload();
  await guest.waitForSelector(CANVAS);
  await expect(guest.locator(EL).first()).not.toContainText('vandalism');
  await expect(owner.locator(EL).first()).not.toContainText('vandalism');

  // --- promoted, the same person may write ----------------------------------
  await owner.getByRole('button', { name: 'Share' }).click();
  await owner
    .locator('li', { hasText: address('guest') })
    .getByLabel('Access level')
    .selectOption('Can edit');
  await owner.keyboard.press('Escape');

  await guest.reload();
  await guest.waitForSelector(CANVAS);
  await expect(guest.getByText('View only')).toHaveCount(0);
  await guest.locator(EL).first().dblclick();
  await guest.keyboard.press('ControlOrMeta+a');
  await guest.keyboard.type('Now I may write');
  await guest.keyboard.press('Escape');

  await expect(owner.locator(EL).first()).toContainText('Now I may write', { timeout: 10_000 });

  // --- everybody else -------------------------------------------------------
  await stranger.goto(`/#/edit?id=${deckId}`);
  // Not "forbidden": a stranger is not told which deck ids exist.
  await expect(stranger.getByText(/does not exist, or nobody has shared it/)).toBeVisible();
  await stranger.goto('/#/decks');
  await expect(stranger.getByText('Shared deck')).toHaveCount(0);

  for (const page of [owner, guest, stranger]) await page.context().close();
});

/**
 * Signed out, there is a front door and one way through it — and following a
 * link to a deck lands you *at that deck* once you are in, rather than at a
 * library you then have to search.
 */
test('signed out, every deck route leads to the front door and back again', async ({ browser }) => {
  const owner = await signedInPage(browser, 'linker');
  const deckId = await newDeck(owner, { title: 'Shared by link' });
  await owner.request.post(`/api/decks/${deckId}/members`, {
    data: { email: address('follower'), role: 'editor' },
  });

  const context = await browser.newContext();
  const page = await context.newPage();

  // The root is a landing page, not somebody's document.
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('present exactly as you built them');

  // A deck link asks for a sign-in, and remembers where it was going.
  await page.goto(`/#/edit?id=${deckId}`);
  await expect(page.getByLabel('Email address')).toBeVisible();

  await signIn(page, address('follower'), `#/edit?id=${deckId}`);
  await page.waitForSelector(CANVAS);
  await expect(page.getByLabel('Deck title')).toHaveValue('Shared by link');

  await owner.context().close();
  await context.close();
});

/**
 * An invitation addressed to somebody who has never been here: the deck is
 * waiting for them the first time they sign in, which is why sign-in and
 * invitation are the same mail.
 */
test('an invitation reaches an address with no account behind it', async ({ browser }) => {
  const owner = await signedInPage(browser, 'inviter');
  const newcomer = address('newcomer');

  await createDeckSaying(owner, 'Made before you arrived', 'Waiting for you');
  await share(owner, newcomer, 'Can edit');

  // Somebody with no account here gets a real message too, and it tells them
  // what following the link will ask of them.
  await expect
    .poll(() => lastMailTo(newcomer)?.text ?? '', { timeout: 10_000 })
    .toContain('do not have an account');

  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, newcomer);

  // No accepting, no code to paste: it is simply there.
  await expect(page.getByText('Waiting for you')).toBeVisible();
  await page.getByText('Waiting for you').click();
  await page.waitForSelector(CANVAS);
  await expect(page.locator(EL).first()).toContainText('Made before you arrived');
  await expect(page.getByText('View only')).toHaveCount(0);

  await owner.context().close();
  await context.close();
});
