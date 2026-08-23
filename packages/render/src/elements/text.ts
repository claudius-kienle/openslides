import { renderMathInHTML } from '../math.ts';
import type { ElementHtmlRenderer } from './types.ts';

/**
 * Rich text, with its formulas drawn.
 *
 * `el.html` is derived from the document's own ProseMirror schema, which is the
 * sanitiser: anything an imported deck brings that the schema does not define —
 * a `<script>`, an `onerror`, a `javascript:` href — does not survive the round
 * trip through `normaliseHTML`, because that is a whitelist rather than a
 * filter. What reaches here is always a document we could have produced.
 *
 * The maths pass is the last step, and it is here rather than in the document
 * so that both renderers make the same call — see `math.ts` for why that is not
 * reveal's job.
 */
export const textRenderer: ElementHtmlRenderer<'text'> = {
  className: 'os-text',
  innerHTML: (el, { macros }) => renderMathInHTML(el.html, macros),
};
