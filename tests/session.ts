import { expect, type Browser, type Page } from '@playwright/test';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { MAIL_SPOOL } from '../playwright.config.ts';

/**
 * Signing in, for the tests that need to.
 *
 * Every deck belongs to an account now, so every spec that opens one starts
 * here. Nothing is stubbed: accounts are created through the real magic-link
 * flow and the link is read out of the spool the development mailer writes,
 * which is the same path a person's inbox is on.
 *
 * Decks are created through the API rather than by clicking through the
 * library, so a test about dragging an element does not fail when a button in
 * the library is renamed. `page.request` shares the page's cookies, so it is
 * the same session either way.
 */

/** Unique per run, so a re-run never inherits an account from the last one. */
const RUN = Date.now().toString(36);

export function address(who: string): string {
  return `${who}-${RUN}@example.test`;
}

function inbox(email: string): string {
  return join(MAIL_SPOOL, `${email.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`);
}

/**
 * `next` is where the person was trying to go — the sign-in page carries it
 * through the mail, so the link comes back to that deck rather than to the
 * library.
 */
export async function signIn(page: Page, email: string, next?: string): Promise<void> {
  // Remove first, so a message from a previous sign-in cannot be mistaken for
  // this one's.
  rmSync(inbox(email), { force: true });

  await page.goto(next ? `/#/signin?next=${encodeURIComponent(next)}` : '/#/signin');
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
  if (next) return;
  await expect(page.getByRole('heading', { name: 'Your decks' })).toBeVisible();
}

/** The last message sent to an address, out of the development mailer's spool. */
export function lastMailTo(email: string): { subject: string; text: string } | null {
  const path = inbox(email);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as { subject: string; text: string };
}

export async function signedInPage(browser: Browser, who: string): Promise<Page> {
  const page = await browser.newContext().then((context) => context.newPage());
  await signIn(page, address(who));
  return page;
}

export interface DeckOptions {
  title?: string;
  /** Fill the new deck with the example document instead of leaving it blank. */
  seed?: 'example';
  /** Create the deck without opening it — for a second client to join. */
  open?: boolean;
}

/** Creates a deck for the signed-in account and returns its id. */
export async function newDeck(page: Page, options: DeckOptions = {}): Promise<string> {
  const response = await page.request.post('/api/decks', {
    data: { title: options.title ?? 'Test deck' },
  });
  if (!response.ok()) throw new Error(`could not create a deck: ${response.status()}`);

  const { deck } = (await response.json()) as { deck: { id: string } };
  if (options.open !== false) await openDeck(page, deck.id, options.seed);
  return deck.id;
}

export async function openDeck(page: Page, id: string, seed?: 'example'): Promise<void> {
  await page.goto(`/#/edit?id=${id}${seed ? '&seed=example' : ''}`);
  await page.waitForSelector('.os-html-editor .os-authored-stage section');
  // The document is only truly open once the socket is, and a test that starts
  // typing before then is testing the local copy.
  await expect(page.locator('.os-presence[data-status="connected"]')).toBeVisible({
    timeout: 15_000,
  });
}
