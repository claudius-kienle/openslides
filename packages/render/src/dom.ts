import { DECK_CSS } from './deck-css.ts';

/**
 * Puts the deck stylesheet into a document.
 *
 * Both consumers need it — the editor canvas and the presentation engine — and
 * if either one mounted its own copy they could drift apart, which is exactly
 * the failure this package exists to prevent. So there is one function, it is
 * idempotent, and it always injects the same string.
 */
export const DECK_STYLE_ID = 'openslides-deck-css';

export function mountDeckStyles(root: Document = document): HTMLStyleElement {
  const existing = root.getElementById(DECK_STYLE_ID);
  if (existing instanceof HTMLStyleElement) return existing;

  const style = root.createElement('style');
  style.id = DECK_STYLE_ID;
  style.textContent = DECK_CSS;
  root.head.appendChild(style);
  return style;
}

/**
 * Injects engine-specific CSS *before* the deck stylesheet, so the deck's own
 * rules keep the last word on anything both of them touch.
 */
export function mountEngineStyles(id: string, css: string, root: Document = document): HTMLStyleElement {
  const existing = root.getElementById(id);
  if (existing instanceof HTMLStyleElement) return existing;

  const style = root.createElement('style');
  style.id = id;
  style.textContent = css;
  root.head.insertBefore(style, mountDeckStyles(root));
  return style;
}
