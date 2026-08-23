// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { transformTextHTML, undefinedMacros } from './text-html.ts';

/**
 * These run against a real DOM because the transform edits a tree — a rendered
 * equation is an element with a subtree of spans inside it, and replacing that
 * with a string is a balanced-tag problem no regular expression should own.
 */
describe('maths', () => {
  /**
   * The state a deck actually arrives in: KaTeX has already drawn the formula,
   * so the element holds a tree of spans and the source survives only on the
   * attribute. Taking the source is what keeps it editable.
   */
  it('takes the source back out of a formula that is already drawn', () => {
    const { html, formulas } = transformTextHTML(
      '<p>Let <span class="eq" data-tex="\\mathcal{X}">' +
        '<span class="katex"><span class="katex-html">𝒳</span></span></span> denote it.</p>',
    );

    expect(html).toBe('<p>Let <span data-latex="\\mathcal{X}" data-type="inline-math"></span> denote it.</p>');
    expect(formulas).toEqual(['\\mathcal{X}']);
  });

  it('keeps several formulas in one sentence, in order', () => {
    const { formulas } = transformTextHTML(
      '<p>a <span data-tex="F"></span> b <span data-tex="[0,1]"></span></p>',
    );
    expect(formulas).toEqual(['F', '[0,1]']);
  });

  it('treats a block-level equation as displayed', () => {
    const { html } = transformTextHTML('<div data-tex="\\frac{a}{b}"></div>');
    expect(html).toBe('<div data-latex="\\frac{a}{b}" data-type="block-math"></div>');
  });

  it('reads the other attribute names decks use', () => {
    expect(transformTextHTML('<p><span data-latex="x"></span></p>').formulas).toEqual(['x']);
    expect(transformTextHTML('<p><span data-katex="y"></span></p>').formulas).toEqual(['y']);
  });

  /** KaTeX's own markup can carry attributes; it is not a second equation. */
  it('does not descend into a formula it has already found', () => {
    const { formulas } = transformTextHTML(
      '<p><span data-tex="x^2"><span data-latex="inner">nope</span></span></p>',
    );
    expect(formulas).toEqual(['x^2']);
  });

  it('leaves prose with no maths in it alone', () => {
    const { html, formulas } = transformTextHTML('<p>Just <strong>words</strong>.</p>');
    expect(html).toBe('<p>Just <strong>words</strong>.</p>');
    expect(formulas).toEqual([]);
  });
});

/**
 * The second pass is a whitelist round trip through ProseMirror, so this is
 * where an imported deck stops being able to carry anything executable.
 */
describe('as a sanitiser', () => {
  it('drops scripts and event handlers', () => {
    expect(transformTextHTML('<p onclick="evil()">text</p><script>evil()</script>').html).toBe('<p>text</p>');
  });

  it('drops the class vocabulary a source theme used', () => {
    expect(transformTextHTML('<p class="fs-24 lvl-1">text</p>').html).toBe('<p>text</p>');
  });
});

describe('undefinedMacros', () => {
  /**
   * KaTeX draws an undefined macro as red literal text rather than failing, so
   * this is how the importer notices that a deck came without its preamble.
   */
  it('names the commands KaTeX could not resolve', () => {
    const rendered =
      '<span class="mord" style="color:#cc0000;">\\sprob</span>' +
      '<span class="mord" style="color:#cc0000;">\\bbE</span>';
    expect(undefinedMacros(rendered).sort()).toEqual(['\\bbE', '\\sprob']);
  });

  it('finds nothing in a formula that rendered', () => {
    expect(undefinedMacros('<span class="mord mathnormal">x</span>')).toEqual([]);
  });
});
