import { afterEach, describe, expect, it } from 'vitest';
import { textRenderer } from './elements/text.ts';
/*
 * The *shape* these depend on — attribute order, escaping — is pinned in
 * `packages/richtext/src/html.test.ts`, beside the code that produces it.
 */
import {
  decodeAttribute,
  getMathRenderer,
  hasMath,
  katexMathRenderer,
  rawMathRenderer,
  renderMathInHTML,
  setMathRenderer,
  type MathRenderer,
} from './math.ts';

afterEach(() => setMathRenderer(katexMathRenderer));

/** Records what it was asked to draw, so the wiring can be asserted directly. */
function spy(): MathRenderer & { calls: { latex: string; display: boolean; macros?: Record<string, string> }[] } {
  const calls: { latex: string; display: boolean; macros?: Record<string, string> }[] = [];
  return {
    calls,
    render(latex, { display, macros }) {
      calls.push({ latex, display, ...(macros ? { macros } : null) });
      return `<math-${display ? 'block' : 'inline'}>${latex}</math-${display ? 'block' : 'inline'}>`;
    },
  };
}

describe('renderMathInHTML', () => {
  it('leaves text with no maths in it exactly as it was', () => {
    const html = '<p>Just words, and a &amp; too.</p>';
    expect(renderMathInHTML(html)).toBe(html);
    expect(hasMath(html)).toBe(false);
  });

  it('draws inline and block through the port, with the right display mode', () => {
    const renderer = spy();
    setMathRenderer(renderer);

    const out = renderMathInHTML(
      '<p>x <span data-latex="x^2" data-type="inline-math"></span></p>' +
        '<div data-latex="\\frac{a}{b}" data-type="block-math"></div>',
    );

    expect(renderer.calls).toEqual([
      { latex: 'x^2', display: false },
      { latex: '\\frac{a}{b}', display: true },
    ]);
    expect(out).toBe('<p>x <math-inline>x^2</math-inline></p><math-block>\\frac{a}{b}</math-block>');
  });

  it('hands the LaTeX over decoded, not escaped', () => {
    const renderer = spy();
    setMathRenderer(renderer);

    renderMathInHTML('<div data-latex="a &amp;= b &quot;c&quot;" data-type="block-math"></div>');
    expect(renderer.calls[0]?.latex).toBe('a &= b "c"');
  });

  it('passes the deck preamble down', () => {
    const renderer = spy();
    setMathRenderer(renderer);

    renderMathInHTML('<p><span data-latex="\\sprob" data-type="inline-math"></span></p>', { '\\sprob': 'p' });
    expect(renderer.calls[0]?.macros).toEqual({ '\\sprob': 'p' });
  });
});

describe('decodeAttribute', () => {
  it('undoes the escaping, ampersand last', () => {
    expect(decodeAttribute('a &amp;= b')).toBe('a &= b');
    expect(decodeAttribute('&quot;q&quot;')).toBe('"q"');
    // `&amp;lt;` is a literal "&lt;", not a "<": the ampersand must be decoded
    // after the entities, or one round trip becomes two.
    expect(decodeAttribute('&amp;lt;')).toBe('&lt;');
  });
});

describe('katexMathRenderer', () => {
  it('draws real mathematics', () => {
    const html = katexMathRenderer.render('x^2', { display: false });
    expect(html).toContain('class="katex');
    expect(html).not.toContain('katex-display');
  });

  it('marks display mode differently', () => {
    expect(katexMathRenderer.render('x^2', { display: true })).toContain('katex-display');
  });

  it('expands the deck preamble', () => {
    const withMacro = katexMathRenderer.render('\\bbE[X]', { display: false, macros: { '\\bbE': '\\mathbb{E}' } });
    expect(withMacro).not.toContain('color:#cc0000');
  });

  /**
   * KaTeX caches expansions into the macro object it is handed. That object is
   * the deck's own `meta.mathMacros`, so passing it directly would rewrite the
   * document as a side effect of drawing it.
   */
  it('does not write into the deck preamble', () => {
    const macros = { '\\bbE': '\\mathbb{E}' };
    katexMathRenderer.render('\\bbE[X]', { display: false, macros });
    expect(Object.keys(macros)).toEqual(['\\bbE']);
  });

  it('shows a broken formula rather than throwing', () => {
    expect(() => katexMathRenderer.render('\\frac{', { display: false })).not.toThrow();
  });
});

describe('rawMathRenderer', () => {
  it('is what a deck looks like with no KaTeX, and still readable', () => {
    expect(rawMathRenderer.render('a < b & "c"', { display: false })).toBe(
      '<span class="os-math--raw">a &lt; b &amp; &quot;c&quot;</span>',
    );
  });
});

describe('the text element', () => {
  it('renders its maths through whichever port is installed', () => {
    setMathRenderer(spy());

    const html = textRenderer.innerHTML(
      { type: 'text', html: '<p><span data-latex="x^2" data-type="inline-math"></span></p>' } as never,
      { macros: undefined },
    );

    expect(html).toBe('<p><math-inline>x^2</math-inline></p>');
  });

  it('is the default port until something replaces it', () => {
    expect(getMathRenderer()).toBe(katexMathRenderer);
  });
});
