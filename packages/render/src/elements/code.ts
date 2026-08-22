import { getHighlighter } from '../highlight.ts';
import { attrs, escapeHtml, type ElementHtmlRenderer } from './types.ts';

/**
 * Code blocks, highlighted at plan time.
 *
 * Both renderers call this one function, so the editor and the presentation
 * tokenise identically — which is why reveal's own highlight plugin stays off.
 * An unknown language falls back to escaped plain text rather than guessing.
 */
export const codeRenderer: ElementHtmlRenderer<'code'> = {
  className: 'os-code',
  innerHTML: (el) => {
    const highlighter = getHighlighter();
    const body = highlighter.supports(el.language)
      ? highlighter.highlight(el.code, el.language)
      : escapeHtml(el.code);

    return (
      `<pre class="os-code__pre"${attrs({ 'data-line-numbers': el.lineNumbers })}>` +
      `<code class="hljs language-${escapeHtml(el.language)}">${body}</code></pre>`
    );
  },
};
