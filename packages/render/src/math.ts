import katex from 'katex';

/**
 * Mathematics, as part of rendering.
 *
 * It deliberately does *not* use reveal's math plugin, for the same reason
 * `highlight.ts` does not use reveal's highlight plugin: `RevealMath.KaTeX`
 * renders on `Reveal.ready`, so a formula would appear in the presentation and
 * the editor canvas would show a literal `\frac{a}{b}` — exactly the drift the
 * parity test exists to catch. Rendering here means both renderers emit the
 * same markup from the same call.
 *
 * The document stores LaTeX source and only LaTeX source. That is what reveal
 * does, it is what slides.com does, and it is what keeps an author's own
 * notation intact: rendering is a decision the renderer makes, every time, and
 * never something baked into the document.
 *
 * The renderer is a one-method port so the implementation can be swapped —
 * MathJax, or a server-side pass — without touching the element renderer.
 */
export interface MathRenderer {
  /**
   * Must return HTML-safe markup: implementations own their escaping, and the
   * input is untrusted — it arrives from imported decks.
   *
   * Must not throw. A formula that cannot be parsed is still a formula the
   * author wrote, and losing it silently is worse than showing it broken.
   */
  render(latex: string, options: MathRenderOptions): string;
}

export interface MathRenderOptions {
  /** Display style, on its own line, rather than inline in a sentence. */
  display: boolean;
  /** The deck's private preamble, from `meta.mathMacros`. */
  macros?: Record<string, string>;
}

export const katexMathRenderer: MathRenderer = {
  render(latex, { display, macros }) {
    try {
      return katex.renderToString(latex, {
        displayMode: display,
        // KaTeX renders unparseable source in red instead of throwing, which
        // is the behaviour we want and the same one the fallback below imitates.
        throwOnError: false,
        output: 'html',
        // KaTeX mutates the macro object it is given, caching expansions into
        // it. Handing it the deck's own table would slowly rewrite the
        // document's data as a side effect of drawing it.
        ...(macros ? { macros: { ...macros } } : null),
      });
    } catch {
      // `throwOnError: false` covers TeX errors; this covers the rest.
      return rawMath(latex);
    }
  },
};

/**
 * What a deck looks like when KaTeX is not available at all.
 *
 * Degrading to "you can read the source" is the point: a blank box loses the
 * author's work with no way to tell that anything was there.
 */
export const rawMathRenderer: MathRenderer = {
  render: (latex) => rawMath(latex),
};

function rawMath(latex: string): string {
  return `<span class="os-math--raw">${escapeHtml(latex)}</span>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let current: MathRenderer = katexMathRenderer;

export function setMathRenderer(renderer: MathRenderer): void {
  current = renderer;
}

export function getMathRenderer(): MathRenderer {
  return current;
}

/**
 * Replaces the maths placeholders in a rich-text fragment with rendered markup.
 *
 * `@tiptap/extension-mathematics` renders KaTeX only inside a live ProseMirror
 * view, so the HTML that reaches this package — derived from the document by
 * `fragmentToHTML` — carries the source and nothing else:
 *
 *   <span data-latex="x^2" data-type="inline-math"></span>
 *   <div data-latex="\frac{a}{b}" data-type="block-math"></div>
 *
 * A regular expression is safe here in a way it would not be on arbitrary HTML,
 * because we own the producer: `generateHTML` emits exactly this shape, with
 * `data-latex` first, and escapes `"` to `&quot;` so the attribute never
 * contains the delimiter. `math.test.ts` pins that shape.
 */
const MATH_TAG = /<(span|div)\s+data-latex="([^"]*)"\s+data-type="(inline|block)-math"><\/\1>/g;

/** Cheap enough to run on every text element, so the common case pays nothing. */
export function hasMath(html: string): boolean {
  return html.includes('-math"');
}

export function renderMathInHTML(html: string, macros?: Record<string, string>): string {
  if (!hasMath(html)) return html;

  return html.replace(MATH_TAG, (_whole, _tag, latex: string, kind: string) =>
    getMathRenderer().render(decodeAttribute(latex), { display: kind === 'block', macros }),
  );
}

/**
 * Undoes the escaping `generateHTML` applied to the attribute. It escapes `&`
 * and `"`; the numeric and named forms are handled anyway, because a document
 * may have been written by an older version or by an importer.
 */
export function decodeAttribute(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, '&');
}
