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
    '<p>x <span data-latex="x^2" data-type="inline-math"></span> y</p>',
    '<div data-latex="\\frac{a}{b}" data-type="block-math"></div>',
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

/**
 * The exact markup a maths node serialises to.
 *
 * `packages/render` substitutes these with a regular expression, which is only
 * safe because this package is the sole producer. If TipTap ever reorders the
 * attributes or stops escaping the quote, this fails here — before formulas
 * quietly stop being drawn.
 */
describe('maths', () => {
  it('writes data-latex first and data-type second', () => {
    expect(normaliseHTML('<p><span data-type="inline-math" data-latex="x^2"></span></p>')).toBe(
      '<p><span data-latex="x^2" data-type="inline-math"></span></p>',
    );
    expect(normaliseHTML('<div data-type="block-math" data-latex="\\frac{a}{b}"></div>')).toBe(
      '<div data-latex="\\frac{a}{b}" data-type="block-math"></div>',
    );
  });

  it('stores the source and nothing else — never the rendered form', () => {
    expect(normaliseHTML('<p><span data-latex="x^2" data-type="inline-math"></span></p>')).not.toContain('katex');
  });

  /** `\begin{aligned}` spanning lines is ordinary in a real deck. */
  it('carries newlines and ampersands through a round trip intact', () => {
    const tex = '\\begin{aligned}\n  a &= b \\\\\n  c &= d\n\\end{aligned}';
    const html = `<div data-latex="${tex.replace(/&/g, '&amp;')}" data-type="block-math"></div>`;

    expect(fragmentToHTML(fragmentFrom(html))).toBe(normaliseHTML(html));
    expect(normaliseHTML(html)).toContain('&amp;=');
  });

  it('escapes the quote, so the value never holds the delimiter', () => {
    const html = normaliseHTML('<div data-latex="\\text{&quot;a&quot;}" data-type="block-math"></div>');
    expect(html.match(/data-latex="([^"]*)"/)?.[1]).toBe('\\text{&quot;a&quot;}');
  });
});

/**
 * The round trip is a whitelist, not a filter: anything the schema does not
 * define is gone. That is what makes it the sanitiser for imported decks —
 * `packages/render/src/elements/text.ts` writes `el.html` out unescaped.
 */
describe('as a sanitiser', () => {
  it('drops scripts, handlers and unknown attributes', () => {
    expect(normaliseHTML('<p>ok</p><script>alert(1)</script>')).toBe('<p>ok</p>');
    expect(normaliseHTML('<p onerror="alert(1)" onclick="x()">ok</p>')).toBe('<p>ok</p>');
    expect(normaliseHTML('<p><img src="x" onerror="alert(1)"></p>')).not.toContain('onerror');
    expect(normaliseHTML('<p class="lvl-1" data-evil="1">ok</p>')).toBe('<p>ok</p>');
  });

  it('refuses a javascript: link', () => {
    expect(normaliseHTML('<p><a href="javascript:alert(1)">x</a></p>')).not.toContain('javascript:');
  });

  it('keeps an ordinary link, with the attributes the schema gives it', () => {
    const html = normaliseHTML('<p><a href="https://example.com">x</a></p>');
    expect(html).toContain('href="https://example.com"');
  });
});
