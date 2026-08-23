import type { Deck, Element, Slide } from '@openslides/schema';
import { elementHtmlRegistry } from './elements/index.ts';
import type { ElementRenderContext } from './elements/types.ts';
import { elementFrameStyle, elementInnerStyle, slideBackgroundStyle, type StyleRecord } from './style.ts';

/**
 * The render plan: a framework-neutral description of exactly what boxes exist,
 * where they are, and how they are styled.
 *
 * `renderDeckHTML` serialises a plan to a string for reveal.js and for export;
 * the React editor consumes the same plan as props. Neither one computes layout
 * itself, so the editor cannot drift from the presentation.
 */

export type RenderMode = 'edit' | 'present' | 'export';

export interface RenderOptions extends ElementRenderContext {
  mode: RenderMode;
}

export interface BoxPlan {
  className: string;
  style: StyleRecord;
  attrs: Record<string, string>;
}

export interface ElementPlan {
  id: string;
  type: Element['type'];
  frame: BoxPlan;
  inner: BoxPlan & { html: string };
}

export interface SlidePlan {
  id: string;
  /** the <section> reveal navigates between */
  slide: BoxPlan;
  /** the fixed-size logical canvas inside it */
  stage: BoxPlan;
  elements: ElementPlan[];
  notes: string;
}

export function planElement(el: Element, options: RenderOptions): ElementPlan {
  const renderer = elementHtmlRegistry[el.type];
  const fragment = options.mode === 'edit' ? undefined : el.fragment;

  return {
    id: el.id,
    type: el.type,
    frame: {
      className: ['os-el', `os-el--${el.type}`, ...(fragment ? ['fragment', fragment.effect] : [])].join(' '),
      style: elementFrameStyle(el),
      attrs: {
        'data-el-id': el.id,
        ...(fragment ? { 'data-fragment-index': String(fragment.index) } : null),
        // reveal matches auto-animate pairs on `data-id`; our own identity lives
        // on `data-el-id` so the two never collide.
        ...(el.autoAnimateId && options.mode !== 'edit' ? { 'data-id': el.autoAnimateId } : null),
        ...(el.locked ? { 'data-locked': 'true' } : null),
      },
    },
    inner: {
      className: `os-el__inner ${renderer.className}`,
      style: {
        ...elementInnerStyle(el.style),
        ...(renderer.innerStyle?.(el as never) ?? {}),
      },
      attrs: {},
      html: renderer.innerHTML(el as never, options),
    },
  };
}

export function planSlide(slide: Slide, deck: Deck, options: RenderOptions): SlidePlan {
  const transition = slide.transition ?? deck.meta.transition;
  // A slide's elements are drawn with the deck's preamble; a caller that
  // already supplied one — a preview of an edit, say — keeps it.
  const context: RenderOptions = { ...options, macros: options.macros ?? deck.meta.mathMacros };

  return {
    id: slide.id,
    slide: {
      className: 'os-slide',
      style: {},
      attrs: {
        'data-slide-id': slide.id,
        ...(options.mode === 'edit' ? null : { 'data-transition': transition }),
        ...(slide.autoAnimate && options.mode !== 'edit' ? { 'data-auto-animate': '' } : null),
      },
    },
    stage: {
      className: `os-stage os-stage--${options.mode}`,
      style: {
        width: deck.meta.width,
        height: deck.meta.height,
        // The deck's master is what a slide is painted on unless it says
        // otherwise, and `{ type: 'none' }` is how it says otherwise.
        ...slideBackgroundStyle(slide.background ?? deck.meta.master),
      },
      attrs: {},
    },
    elements: slide.elements.map((el) => planElement(el, context)),
    notes: slide.notes,
  };
}

export function planDeck(deck: Deck, options: RenderOptions): SlidePlan[] {
  return deck.slides.map((slide) => planSlide(slide, deck, options));
}
