import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { newDeck, signedInPage } from './session.ts';

test('authors HTML objects through a familiar slide canvas', async ({ browser }) => {
  const page = await signedInPage(browser, 'html-author');
  await newDeck(page, { title: 'HTML deck' });

  await page.locator('.os-format-toolbar').getByRole('button', { name: 'Text box' }).click();
  const object = page.locator('.os-authored-stage [data-os-id]').first();
  await expect(object).toContainText('Text');
  await object.dblclick();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Authored as HTML');
  await page.locator('.os-speaker-notes').click();
  await expect(object).toContainText('Authored as HTML');

  await page.locator('.os-speaker-notes').fill('Presenter-only note');
  await expect(page.locator('.os-filmstrip button')).toHaveCount(1);
  await page.getByText('Slide', { exact: true }).click();
  await page.getByRole('button', { name: 'New slide' }).click();
  await expect(page.locator('.os-filmstrip button')).toHaveCount(2);
});

test('developer source is sanitized and becomes the live slide', async ({ browser }) => {
  const page = await signedInPage(browser, 'html-source');
  await newDeck(page);
  await page.getByText('Tools', { exact: true }).click();
  await page.getByRole('button', { name: 'Developer mode' }).click();
  await page.getByRole('button', { name: 'Edit slide HTML' }).click();
  const source = page.getByRole('dialog').locator('textarea');
  await source.fill('<section data-transition="fade"><h2 data-os-id="heading" onclick="alert(1)">Native Reveal HTML</h2><script>alert(1)</script></section>');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  const authored = page.locator('.os-authored-stage');
  await expect(authored.locator('[data-os-id="heading"]')).toHaveText('Native Reveal HTML');
  await expect(authored.locator('[onclick]')).toHaveCount(0);
  await expect(authored.locator('script')).toHaveCount(0);
});

test('persists a Yjs document and generated Reveal mirror on disk', async ({ browser }) => {
  const page = await signedInPage(browser, 'html-disk');
  const id = await newDeck(page, { title: 'Disk deck' });
  await page.locator('.os-format-toolbar').getByRole('button', { name: 'Text box' }).click();

  const directory = resolve('.data/test-assets', id);
  await expect.poll(async () => readFile(resolve(directory, 'document.yjs')).then(() => true).catch(() => false), { timeout: 10_000 }).toBe(true);
  await expect.poll(async () => readFile(resolve(directory, 'index.html'), 'utf8').catch(() => ''), { timeout: 10_000 }).toContain('data-os-id');

  const presentation = await page.context().newPage();
  await presentation.goto(`/#/present?id=${id}`);
  await expect(presentation.locator('.reveal section.present [data-os-id]')).toBeVisible({ timeout: 10_000 });
});

test('two clients converge on HTML tree changes', async ({ browser }) => {
  const first = await signedInPage(browser, 'html-collab');
  const id = await newDeck(first);
  const second = await signedInPage(browser, 'html-collab');
  await second.goto(`/#/edit?id=${id}`);
  await expect(second.locator('.os-presence[data-status="connected"]')).toBeVisible({ timeout: 15_000 });

  await first.locator('.os-format-toolbar').getByRole('button', { name: 'Shape' }).click();
  await expect(second.locator('.os-authored-stage [data-os-id]')).toHaveCount(1, { timeout: 10_000 });
});
