/// <reference path="./reveal.d.ts" />
import type { PresentationEvent, PresentationHandle, PresentationState, PresentOptions } from '@openslides/core';
import type { HtmlDeckSnapshot } from '@openslides/document';
import Reveal, { type RevealOptions } from 'reveal.js';
import RevealHighlight from 'reveal.js/plugin/highlight/highlight.esm.js';
import RevealMath from 'reveal.js/plugin/math/math.esm.js';
import RevealNotes from 'reveal.js/plugin/notes/notes.esm.js';
import 'reveal.js/dist/reveal.css';

export interface HtmlPresentationEngine {
  mount(container: HTMLElement, deck: HtmlDeckSnapshot, options?: PresentOptions): Promise<PresentationHandle<HtmlDeckSnapshot>>;
}

function mountStyles(deck: HtmlDeckSnapshot): HTMLStyleElement {
  const style = document.createElement('style');
  style.dataset.openslidesDeck = 'html';
  style.textContent = `
.reveal .slides>section{padding:0;width:100%;height:100%;top:0!important;text-align:left}
.reveal .slides{ text-align:left }
${deck.themeCss}`;
  document.head.append(style);
  return style;
}

export const htmlRevealEngine: HtmlPresentationEngine = {
  async mount(container, deck, options = {}) {
    const root = document.createElement('div');
    root.className = 'reveal';
    const slides = document.createElement('div');
    slides.className = 'slides';
    slides.innerHTML = deck.slidesHtml;
    root.append(slides);
    container.replaceChildren(root);
    let style = mountStyles(deck);
    let rendered = deck.slidesHtml;
    const reveal = new Reveal(root, {
      width: deck.width,
      height: deck.height,
      margin: 0,
      center: false,
      embedded: options.embedded ?? false,
      controls: options.controls ?? true,
      progress: options.progress ?? false,
      slideNumber: options.slideNumber ?? false,
      keyboard: options.keyboard ?? true,
      hash: false,
      transition: options.transitionsDisabled ? 'none' : deck.transition,
      plugins: [RevealHighlight, RevealMath.KaTeX, RevealNotes],
      katex: { macros: deck.mathMacros ?? {} },
    } as RevealOptions);
    await reveal.initialize();
    if (options.slideIndex !== undefined) reveal.slide(options.slideIndex, 0, options.fragmentIndex);

    const listeners = new Map<PresentationEvent, Set<(state: PresentationState) => void>>();
    const state = (): PresentationState => {
      const indices = reveal.getIndices();
      return { slideIndex: indices.h ?? 0, fragmentIndex: indices.f ?? -1 };
    };
    const emit = () => { for (const listener of listeners.get('slidechange') ?? []) listener(state()); };
    reveal.on('slidechanged', emit);
    reveal.on('fragmentshown', emit);
    reveal.on('fragmenthidden', emit);
    let destroyed = false;

    return {
      goTo: (slideIndex, fragmentIndex) => reveal.slide(slideIndex, 0, fragmentIndex),
      next: () => reveal.next(),
      prev: () => reveal.prev(),
      getState: state,
      sync(next: HtmlDeckSnapshot) {
        if (destroyed || next.slidesHtml === rendered) return;
        rendered = next.slidesHtml;
        const position = state();
        slides.innerHTML = rendered;
        style.remove();
        style = mountStyles(next);
        reveal.sync();
        reveal.slide(position.slideIndex, 0, position.fragmentIndex);
      },
      on(event, listener) {
        const set = listeners.get(event) ?? new Set();
        set.add(listener);
        listeners.set(event, set);
        return () => set.delete(listener);
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        reveal.off('slidechanged', emit);
        reveal.off('fragmentshown', emit);
        reveal.off('fragmenthidden', emit);
        reveal.destroy();
        style.remove();
        container.replaceChildren();
      },
    } as PresentationHandle<HtmlDeckSnapshot>;
  },
};
