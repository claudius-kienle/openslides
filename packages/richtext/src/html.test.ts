import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { fragmentToHTML, htmlToFragment, normaliseHTML } from './html.ts';

/**
 * The conversion these tests guard runs on every snapshot read, so it has to be
 * both lossless for the markup we actually produce and stable — an unstable
 * round trip would show up much later as a parity failure.
 */

function fragmentFrom(html: string): Y.XmlFragment {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment('content');
  htmlToFragment(html, fragment);
  return fragment;
}

describe('round trip', () => {
  const cases = [
    '<p>Hello</p>',
    '<h1>Title</h1>',
    '<h2>Sub</h2><p>Body</p>',
    '<p><strong>bold</strong> and <em>italic</em></p>',
    '<ul><li><p>one</p></li><li><p>two</p></li></ul>',
    '<p style="text-align: center">centred</p>',
  ];

  for (const html of cases) {
    it(`preserves ${html.slice(0, 32)}`, () => {
      expect(fragmentToHTML(fragmentFrom(html))).toBe(normaliseHTML(html));
    });
  }

  it('is idempotent, so a second read never changes the markup', () => {
    const once = normaliseHTML('<h1>Title</h1><p>Body</p>');
    expect(normaliseHTML(once)).toBe(once);
  });

  it('gives an empty element a paragraph to put the cursor in', () => {
    expect(fragmentToHTML(fragmentFrom(''))).toBe('<p></p>');
  });

  it('drops markup the schema does not allow rather than passing it through', () => {
    const html = fragmentToHTML(fragmentFrom('<p>safe</p><script>alert(1)</script>'));
    expect(html).not.toContain('script');
    expect(html).toContain('safe');
  });
});
