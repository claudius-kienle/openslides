import { DECK_CSS } from './deck-css.ts';
import { scopeThemeCss } from './theme-css.ts';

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
 * KaTeX's stylesheet, mounted the first time a deck is found to contain maths.
 *
 * Lazy because it is 364 kB of embedded faces: a deck with no formulas in it
 * should not download them, and most decks have none. Injected *before* the
 * deck stylesheet so `deck.css` keeps the last word — the same ordering
 * `mountEngineStyles` uses, and for the same reason.
 *
 * Idempotent and safe to call on every render.
 */
export const KATEX_STYLE_ID = 'openslides-katex-css';

export async function ensureMathStyles(root: Document = document): Promise<void> {
  if (root.getElementById(KATEX_STYLE_ID)) return;

  const { KATEX_CSS } = await import('./katex-css.ts');
  // Another call may have won the race while the import was in flight.
  if (root.getElementById(KATEX_STYLE_ID)) return;

  const style = root.createElement('style');
  style.id = KATEX_STYLE_ID;
  style.textContent = KATEX_CSS;
  root.head.insertBefore(style, mountDeckStyles(root));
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

/**
 * The deck's own stylesheet, mounted after `deck.css` so it can win.
 *
 * Unlike the two above this is *document state*, not a constant: a deck's theme
 * changes while somebody is editing it, and a collaborator's change to it has
 * to land here too. So it updates in place rather than returning early, and
 * passing an empty theme removes it — which is what makes switching decks in
 * one document safe.
 *
 * `scopeThemeCss` is applied here, at the last possible moment, rather than
 * trusted to have been applied at the point of import. It is idempotent, and a
 * guarantee that is re-made on every render is one that cannot be bypassed by
 * writing to the document directly.
 */
export const THEME_STYLE_ID = 'openslides-theme-css';

export function mountThemeStyles(css: string | undefined, root: Document = document): void {
  const scoped = css ? scopeThemeCss(css) : '';
  const existing = root.getElementById(THEME_STYLE_ID);

  if (!scoped) {
    existing?.remove();
    return;
  }

  if (existing instanceof HTMLStyleElement) {
    if (existing.textContent !== scoped) existing.textContent = scoped;
    return;
  }

  const style = root.createElement('style');
  style.id = THEME_STYLE_ID;
  style.textContent = scoped;
  // After the deck stylesheet: `mountDeckStyles` is idempotent, so this both
  // guarantees `deck.css` is present and gives the theme the last word.
  mountDeckStyles(root).after(style);
}
