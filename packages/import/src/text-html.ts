import { normaliseHTML } from '@openslides/richtext';

/**
 * A measured node's markup, turned into markup the document can hold.
 *
 * Two passes, and the order matters. First the things openslides *does* have a
 * representation for are rewritten into the shape its schema expects — a
 * rendered formula back into its source, for instance. Then `normaliseHTML`
 * round-trips the result through ProseMirror, which drops everything else.
 *
 * That second pass is also the sanitiser: it is a whitelist, not a filter, so a
 * `<script>` or an `onerror` in an imported deck does not survive it. Nothing
 * downstream has to be careful — `packages/render` writes `el.html` out
 * unescaped, and can, because of this.
 */

/** Where a rendered equation keeps its source, by convention across decks. */
const TEX_ATTRIBUTES = ['data-tex', 'data-latex', 'data-katex'];

export interface TextTransformResult {
  html: string;
  /** LaTeX found, in document order — so the caller can check it renders. */
  formulas: string[];
}

/**
 * The browser is where this runs; a parser is injected so the rules can be
 * tested under Node.
 */
export type ParseHTML = (html: string) => Document;

export const domParseHTML: ParseHTML = (html) =>
  // The doctype is not decoration: without it the parsed document is in quirks
  // mode, where box sizing and baseline alignment differ from the page the
  // fragment was measured in.
  new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, 'text/html');

export function transformTextHTML(html: string, parse: ParseHTML = domParseHTML): TextTransformResult {
  const document_ = parse(html);
  const body = document_.body;
  const formulas: string[] = [];

  convertMath(body, formulas);

  return { html: normaliseHTML(body.innerHTML), formulas };
}

/**
 * Rendered equations, back into source.
 *
 * A deck's maths reaches us already drawn — KaTeX has replaced the element's
 * contents with a tree of spans — but the source survives on the attribute the
 * author's tooling put it in. Taking the source rather than the rendering is
 * the whole point: it stays editable, it re-renders at whatever size the slide
 * ends up, and it is what reveal and slides.com both store.
 *
 * Whether a formula is inline or displayed is read from how it was laid out,
 * not from a class name, so this works on a deck whose conventions we have
 * never seen.
 */
function convertMath(root: Element, formulas: string[]): void {
  const selector = TEX_ATTRIBUTES.map((name) => `[${name}]`).join(',');

  for (const element of [...root.querySelectorAll(selector)]) {
    const latex = texOf(element);
    if (latex === null) continue;

    // A formula inside a formula is KaTeX's own markup, not a second equation.
    if (element.parentElement?.closest(selector)) continue;

    formulas.push(latex);

    const display = isDisplayed(element);
    const replacement = root.ownerDocument.createElement(display ? 'div' : 'span');
    replacement.setAttribute('data-type', display ? 'block-math' : 'inline-math');
    replacement.setAttribute('data-latex', latex);
    element.replaceWith(replacement);
  }
}

function texOf(element: Element): string | null {
  for (const name of TEX_ATTRIBUTES) {
    const value = element.getAttribute(name);
    if (value !== null && value.trim() !== '') return value;
  }
  return null;
}

/**
 * Displayed if it is laid out as a block, or if it is the only thing on its
 * line. `\displaystyle` inside the source is a third hint, and the one decks
 * converted from other tools tend to carry.
 */
function isDisplayed(element: Element): boolean {
  const tag = element.tagName.toLowerCase();
  if (tag === 'div' || tag === 'p') return true;

  const parent = element.parentElement;
  if (parent && parent.children.length === 1 && (parent.textContent ?? '').trim() === (element.textContent ?? '').trim()) {
    return /\bdisplaystyle\b/.test(element.getAttribute('data-tex') ?? '');
  }

  return false;
}

/**
 * Commands a formula uses that KaTeX will not know.
 *
 * KaTeX draws an undefined macro as red literal text rather than failing, so a
 * deck imported without its author's preamble looks broken in a way that is
 * easy to miss on slide 40. Naming the missing macros turns that into something
 * the person importing can act on.
 */
export function undefinedMacros(rendered: string): string[] {
  const names = new Set<string>();

  for (const match of rendered.matchAll(/style="color:#cc0000;?"[^>]*>([^<]+)</g)) {
    const text = match[1]?.trim();
    if (text?.startsWith('\\')) names.add(text);
  }

  return [...names];
}
