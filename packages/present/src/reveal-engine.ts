/// <reference path="./reveal.d.ts" />
import type {
  PresentationEngine,
  PresentationEvent,
  PresentationHandle,
  PresentationState,
} from '@openslides/core';
import type { Deck } from '@openslides/schema';
import {
  ensureMathStyles,
  mountDeckStyles,
  mountEngineStyles,
  mountThemeStyles,
  renderDeckHTML,
} from '@openslides/render';
import Reveal, { type RevealOptions } from 'reveal.js';
import 'reveal.js/dist/reveal.css';
import { REVEAL_OVERRIDES_CSS } from './reveal-overrides.ts';

/**
 * reveal.js behind the `PresentationEngine` port.
 *
 * The editor never imports this module's dependency: it receives a
 * `PresentationEngine` and calls `mount`. That is what keeps reveal's DOM
 * lifecycle, keyboard bindings and transform stack out of the editor entirely —
 * the two renderers share coordinates, not code paths.
 */

function ensureStyles(rendered: string, deck: Deck): void {
  mountDeckStyles();
  // After the deck stylesheet rather than before it: this one belongs to the
  // document, and the document has the last word on its own slides.
  mountThemeStyles(deck.meta.themeCss);
  // Injected ahead of the deck stylesheet, so the deck's own typography beats
  // anything reveal's stylesheet asserts.
  mountEngineStyles('openslides-reveal-overrides', REVEAL_OVERRIDES_CSS);
  // Asked of the rendered markup rather than the document: it is what needs
  // styling, and a deck with no formulas never downloads the faces.
  if (rendered.includes('class="katex')) void ensureMathStyles();
}

export const revealEngine: PresentationEngine = {
  async mount(container, deck, options = {}): Promise<PresentationHandle> {
    const root = document.createElement('div');
    root.className = 'reveal';
    const slides = document.createElement('div');
    slides.className = 'slides';
    let rendered = renderDeckHTML(deck, { mode: 'present' });
    ensureStyles(rendered, deck);
    slides.innerHTML = rendered;
    root.appendChild(slides);
    container.replaceChildren(root);

    const reveal = new Reveal(root, {
      // The logical coordinate system, identical to the editor canvas. Reveal
      // then applies exactly one scale transform, as the editor does.
      width: deck.meta.width,
      height: deck.meta.height,
      margin: 0,
      // Without this reveal vertically centres each section and absolute
      // positioning silently shifts. It is the single most important line here.
      center: false,
      embedded: options.embedded ?? false,
      controls: options.controls ?? true,
      progress: options.progress ?? false,
      slideNumber: options.slideNumber ?? false,
      keyboard: options.keyboard ?? true,
      hash: false,
      transition: options.transitionsDisabled ? 'none' : deck.meta.transition,
      backgroundTransition: options.transitionsDisabled ? 'none' : 'fade',
    } satisfies RevealOptions);

    await reveal.initialize();
    if (options.slideIndex !== undefined) {
      reveal.slide(options.slideIndex, 0, options.fragmentIndex);
    }

    const listeners = new Map<PresentationEvent, Set<(state: PresentationState) => void>>();

    function state(): PresentationState {
      const indices = reveal.getIndices();
      return { slideIndex: indices.h ?? 0, fragmentIndex: indices.f ?? -1 };
    }

    function emit(event: PresentationEvent): void {
      for (const listener of listeners.get(event) ?? []) listener(state());
    }

    const onSlideChanged = (): void => emit('slidechange');
    const onFragment = (): void => emit('slidechange');
    reveal.on('slidechanged', onSlideChanged);
    reveal.on('fragmentshown', onFragment);
    reveal.on('fragmenthidden', onFragment);

    let destroyed = false;

    return {
      goTo: (slideIndex, fragmentIndex) => reveal.slide(slideIndex, 0, fragmentIndex),
      next: () => reveal.next(),
      prev: () => reveal.prev(),
      getState: state,

      sync(next) {
        if (destroyed) return;

        /*
         * Re-rendering means replacing every slide in the document and putting
         * reveal back where it was, which is visible: the deck blinks. Most
         * changes that reach a presentation change nothing it draws — a
         * collaborator's selection, a slide nobody is on, an edit that
         * round-trips to the same markup — so the cheap string compare is what
         * keeps the projector still.
         */
        const html = renderDeckHTML(next, { mode: 'present' });
        if (html === rendered) return;
        rendered = html;

        const position = state();
        slides.innerHTML = html;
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
        reveal.off('slidechanged', onSlideChanged);
        reveal.off('fragmentshown', onFragment);
        reveal.off('fragmenthidden', onFragment);
        reveal.destroy();
        container.replaceChildren();
      },
    };
  },
};

