import { expect, test, type Browser, type Page } from '@playwright/test';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { MAIL_SPOOL } from '../playwright.config.ts';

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

/** Unique per run, so a re-run never inherits an account from the last one. */
const RUN = Date.now().toString(36);
const address = (who: string): string => `${who}-${RUN}@example.test`;

function inbox(email: string): string {
  return join(MAIL_SPOOL, `${email.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`);
}

/**
 * Sign in the way a person does: ask for a link, open the one that arrives.
 * The spool file is removed first so a stale message cannot be mistaken for
 * this one's.
 */
async function signIn(page: Page, email: string): Promise<void> {
  rmSync(inbox(email), { force: true });

  await page.goto('/#/signin');
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send me a sign-in link' }).click();
  await expect(page.getByText('Check your inbox.')).toBeVisible();

  await expect
    .poll(() => existsSync(inbox(email)), {
      timeout: 10_000,
      message: `no sign-in link arrived for ${email}`,
    })
    .toBe(true);

  const mail = JSON.parse(readFileSync(inbox(email), 'utf8')) as { text: string };
  const link = /https?:\/\/\S+/.exec(mail.text)?.[0];
  if (!link) throw new Error(`no link in the message to ${email}`);

  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Your decks' })).toBeVisible();
}

async function signedInPage(browser: Browser, who: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, address(who));
  return page;
}

/** A deck with one text element saying `text`, created through the interface. */
async function createDeckSaying(page: Page, text: string): Promise<string> {
  await page.getByRole('button', { name: 'New deck' }).click();
  await page.waitForSelector(CANVAS);

  await page.locator('.os-toolbar').getByRole('button', { name: 'Text', exact: true }).click();
  await expect(page.locator(EL)).toHaveCount(1);
  await page.locator(EL).first().dblclick();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(text);
  await page.keyboard.press('Escape');
  await expect(page.locator(EL).first()).toContainText(text);

  const id = new URL(page.url()).hash.match(/id=([\w-]+)/)?.[1];
  if (!id) throw new Error(`no deck id in ${page.url()}`);
  return id;
}

async function share(page: Page, email: string, access: 'Can view' | 'Can edit'): Promise<void> {
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByPlaceholder('colleague@example.com').fill(email);
  await page.locator('form').getByLabel('Access level').selectOption(access);
  await page.getByRole('button', { name: 'Share', exact: true }).last().click();
  await expect(page.getByText(/has access|will get the deck/)).toBeVisible();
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

  await guest.reload();
  await expect(guest.getByText('Untitled deck')).toBeVisible();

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
  await expect(stranger.getByText('Untitled deck')).toHaveCount(0);

  for (const page of [owner, guest, stranger]) await page.context().close();
});

/**
 * The other half of the round, and the one that is easy to break by accident:
 * accounts are an addition, not a gate. The editor still opens for someone who
 * has never signed in, and still saves.
 */
test('the editor still works with no account at all', async ({ page }) => {
  await page.goto('/#/edit?fresh&empty');
  await page.waitForSelector(CANVAS);

  await page.locator('.os-toolbar').getByRole('button', { name: 'Text', exact: true }).click();
  await expect(page.locator(EL)).toHaveCount(1);
  await expect(page.getByText('View only')).toHaveCount(0);
});

/**
 * An invitation addressed to somebody who has never been here: the deck is
 * waiting for them the first time they sign in, which is why sign-in and
 * invitation are the same mail.
 */
test('an invitation reaches an address with no account behind it', async ({ browser }) => {
  const owner = await signedInPage(browser, 'inviter');
  const newcomer = address('newcomer');

  await createDeckSaying(owner, 'Made before you arrived');
  await share(owner, newcomer, 'Can edit');

  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, newcomer);

  // No accepting, no code to paste: it is simply there.
  await expect(page.getByText('Untitled deck')).toBeVisible();
  await page.getByText('Untitled deck').click();
  await page.waitForSelector(CANVAS);
  await expect(page.locator(EL).first()).toContainText('Made before you arrived');
  await expect(page.getByText('View only')).toHaveCount(0);

  await owner.context().close();
  await context.close();
});
