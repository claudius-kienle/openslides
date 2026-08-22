import { expect, test } from '@playwright/test';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

/**
 * The exit criterion for the whole architecture: a slide drawn by the editor
 * canvas and the same slide drawn by reveal.js must be the same pixels.
 *
 * If this fails, the coordinate system is wrong and every feature built on top
 * of it inherits the bug — so it is worth failing the build over.
 */

const SLIDES = [0, 1];
/** Anti-aliasing of rotated edges differs slightly between compositing paths. */
const MAX_DIFFERING_RATIO = 0.005;

for (const slide of SLIDES) {
  test(`slide ${slide + 1} renders identically in the editor and in reveal.js`, async ({ page }) => {
    const capture = async (layer: 'editor' | 'reveal'): Promise<{ png: Buffer; drawn: number }> => {
      await page.goto(`/#/parity?bare&layer=${layer}&slide=${slide}`);
      // Both layers paint the deck's own fonts and a data-URI image, so waiting
      // for fonts plus a frame is enough; nothing here touches the network.
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(400);

      // Two blank pages also match perfectly, so the pixels only count as
      // evidence once the layer is known to have drawn something.
      // reveal keeps every slide in the DOM, so only the visible one is counted.
      const scope = layer === 'editor' ? '.os-stage--edit' : '.os-slide.present';
      const drawn = await page.locator(`${scope} .os-el`).count();
      expect(drawn, `${layer} rendered no elements`).toBeGreaterThan(0);

      return { png: await page.screenshot(), drawn };
    };

    const editorLayer = await capture('editor');
    const revealLayer = await capture('reveal');
    expect(revealLayer.drawn, 'both layers draw the same elements').toBe(editorLayer.drawn);

    const editor = PNG.sync.read(editorLayer.png);
    const reveal = PNG.sync.read(revealLayer.png);

    expect(reveal.width).toBe(editor.width);
    expect(reveal.height).toBe(editor.height);

    const diff = new PNG({ width: editor.width, height: editor.height });
    const differing = pixelmatch(editor.data, reveal.data, diff.data, editor.width, editor.height, {
      threshold: 0.15,
    });

    const ratio = differing / (editor.width * editor.height);
    test.info().annotations.push({ type: 'diff', description: `${(ratio * 100).toFixed(4)}% of pixels differ` });
    await test.info().attach(`slide-${slide + 1}-diff`, {
      body: PNG.sync.write(diff),
      contentType: 'image/png',
    });

    expect(ratio, `${(ratio * 100).toFixed(3)}% of pixels differ`).toBeLessThan(MAX_DIFFERING_RATIO);
  });
}
