import { attrs, escapeHtml, type ElementHtmlRenderer } from './types.ts';

/**
 * Deliberately unhighlighted for now: reveal's highlight.js plugin would restyle
 * the block in present mode only, which is precisely the kind of drift the
 * parity check exists to catch. Highlighting lands in both renderers together.
 */
export const codeRenderer: ElementHtmlRenderer<'code'> = {
  className: 'os-code',
  innerHTML: (el) =>
    `<pre class="os-code__pre"${attrs({ 'data-line-numbers': el.lineNumbers })}>` +
    `<code class="language-${escapeHtml(el.language)}">${escapeHtml(el.code)}</code></pre>`,
};
