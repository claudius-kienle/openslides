import type { Deck } from '@openslides/schema';
import { DECK_CSS } from './deck-css.ts';
import { KATEX_CSS } from './katex-css.ts';
import { escapeHtml } from './elements/index.ts';
import { planDeck, type BoxPlan, type ElementPlan, type RenderOptions, type SlidePlan } from './plan.ts';
import { cssText } from './style.ts';
import { scopeThemeCss } from './theme-css.ts';

/**
 * Plan → HTML string. The only thing this file decides is punctuation; every
 * layout and styling decision was already made in `plan.ts`, which is what the
 * editor renders from too.
 */

function box(plan: BoxPlan): string {
  const style = cssText(plan.style);
  const attributes = Object.entries(plan.attrs)
    .map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${escapeHtml(v)}"`))
    .join('');
  return `class="${plan.className}"${style ? ` style="${style}"` : ''}${attributes}`;
}

export function renderElementHTML(plan: ElementPlan): string {
  return `<div ${box(plan.frame)}><div ${box(plan.inner)}>${plan.inner.html}</div></div>`;
}

export function renderSlideHTML(plan: SlidePlan): string {
  const elements = plan.elements.map(renderElementHTML).join('');
  const notes = plan.notes ? `<aside class="notes">${escapeHtml(plan.notes)}</aside>` : '';
  return `<section ${box(plan.slide)}><div ${box(plan.stage)}>${elements}</div>${notes}</section>`;
}

/** The `<section>` list reveal.js expects inside `.reveal > .slides`. */
export function renderDeckHTML(deck: Deck, options: RenderOptions): string {
  return planDeck(deck, options).map(renderSlideHTML).join('');
}

/**
 * Whether a rendered deck needs KaTeX's stylesheet.
 *
 * Asked of the *output* rather than the document, because that is what has to
 * be styled — and it keeps the check to a substring search over a string we
 * already have.
 */
function needsMathStyles(html: string): boolean {
  return html.includes('class="katex');
}

export interface StandaloneOptions extends RenderOptions {
  /** Paths to reveal's assets, relative to the emitted file. */
  revealCssHref?: string;
  revealScriptSrc?: string;
  /** Extra CSS injected after `DECK_CSS` — the presentation engine's overrides. */
  extraCss?: string;
}

/**
 * A complete, self-contained HTML document. Used by the "download as a static
 * reveal.js bundle" export: the deck must run from a file:// URL with no server
 * and no build step, which is the credibility feature for an open-source tool.
 */
export function renderStandaloneHTML(deck: Deck, options: StandaloneOptions): string {
  const {
    revealCssHref = 'reveal/reveal.css',
    revealScriptSrc = 'reveal/reveal.js',
    extraCss = '',
  } = options;

  const slides = renderDeckHTML(deck, options);
  // KaTeX's faces are embedded in that string, so the export stays a folder
  // that opens from a file:// URL with nothing else beside it.
  const mathCss = needsMathStyles(slides) ? `<style>${KATEX_CSS}</style>` : '';
  // The deck's own stylesheet, last, so it wins — and scoped here as it is
  // scoped in the browser, by the same function, so an exported deck and an
  // edited one cannot disagree about what a theme is allowed to reach.
  const themeCss = deck.meta.themeCss ? `<style>${scopeThemeCss(deck.meta.themeCss)}</style>` : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(deck.meta.title)}</title>
<link rel="stylesheet" href="${escapeHtml(revealCssHref)}">
<style>${extraCss}</style>
${mathCss}
<style>${DECK_CSS}</style>
${themeCss}
</head>
<body>
<div class="reveal"><div class="slides">${slides}</div></div>
<script src="${escapeHtml(revealScriptSrc)}"></script>
<script>
Reveal.initialize({ width: ${deck.meta.width}, height: ${deck.meta.height}, margin: 0, center: false, hash: true });
</script>
</body>
</html>`;
}
