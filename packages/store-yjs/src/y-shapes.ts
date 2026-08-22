import { htmlToFragment } from '@openslides/richtext';
import type { Background, Deck, Element, Fragment, Slide, Style } from '@openslides/schema';
import * as Y from 'yjs';

/**
 * How the deck document is laid out in Yjs, and how plain JSON is converted into
 * it. This file and `snapshot.ts` are the only two places that know the CRDT's
 * shape — everything above the `DeckStore` port sees plain JSON.
 *
 *   doc.getMap('meta')      → DeckMeta fields
 *   doc.getArray('slides')  → Y.Array<Y.Map>  (array order = slide order)
 *     slide.get('elements') → Y.Array<Y.Map>  (array order = z-order)
 *       element.get('style')→ Y.Map           (per-property merging)
 *
 * Every element field is a top-level key of its Y.Map so that two users dragging
 * different elements — or one resizing while another recolours the same one —
 * merge without conflict.
 */

export const META_KEY = 'meta';
export const SLIDES_KEY = 'slides';
/**
 * Rich text lives in a `Y.XmlFragment` under this key rather than as an `html`
 * string, so two people typing in the same box merge per character. The plain
 * JSON view still exposes `html` — it is derived on read, in `snapshot.ts`.
 */
export const TEXT_CONTENT_KEY = 'content';

export type YSlide = Y.Map<unknown>;
export type YElement = Y.Map<unknown>;

export function metaMap(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap(META_KEY);
}

export function slidesArray(doc: Y.Doc): Y.Array<YSlide> {
  return doc.getArray<YSlide>(SLIDES_KEY);
}

export function elementsArray(slide: YSlide): Y.Array<YElement> {
  return slide.get('elements') as Y.Array<YElement>;
}

export function styleMap(element: YElement): Y.Map<unknown> {
  return element.get('style') as Y.Map<unknown>;
}

export function textFragment(element: YElement): Y.XmlFragment | undefined {
  const content = element.get(TEXT_CONTENT_KEY);
  return content instanceof Y.XmlFragment ? content : undefined;
}

export function findSlide(doc: Y.Doc, slideId: string): YSlide | undefined {
  return slidesArray(doc)
    .toArray()
    .find((slide) => slide.get('id') === slideId);
}

export function findElement(slide: YSlide, elementId: string): { element: YElement; index: number } | undefined {
  const elements = elementsArray(slide).toArray();
  const index = elements.findIndex((el) => el.get('id') === elementId);
  const element = elements[index];
  return element ? { element, index } : undefined;
}

// ---------------------------------------------------------------------------
// plain JSON → Y
// ---------------------------------------------------------------------------

export function toYElement(element: Element): YElement {
  const { style, ...rest } = element;
  const map = new Y.Map<unknown>();

  for (const [key, value] of Object.entries(rest)) {
    // `html` is not stored: text content becomes a fragment below.
    if (key === 'html' || value === undefined) continue;
    map.set(key, value as Y.Map<unknown> | string | number | boolean | Fragment);
  }

  map.set('style', toYStyle(style));
  if (element.type === 'text') map.set(TEXT_CONTENT_KEY, newTextFragment(element.html));

  return map;
}

/**
 * Deep-copies an element, nested Y types included.
 *
 * Reordering and duplication used to go through `toJSON()` and back, which
 * worked while every field was a primitive. Text content is now a
 * `Y.XmlFragment`, and JSON does not survive that trip — so copy the CRDT types
 * directly and let Yjs do it.
 */
export function cloneYElement(element: YElement): YElement {
  return element.clone();
}

export function cloneYSlide(slide: YSlide): YSlide {
  return slide.clone();
}

/**
 * Builds a text fragment for an element that has not been inserted yet.
 *
 * The content is written into a throwaway document first and then cloned out.
 * Populating a detached type directly does work, but Yjs warns on every read of
 * one — and a warning printed for every element created is noise that would
 * eventually hide something real.
 */
export function newTextFragment(html: string): Y.XmlFragment {
  const scratch = new Y.Doc();
  const attached = scratch.getXmlFragment('content');
  htmlToFragment(html, attached);

  const detached = attached.clone();
  scratch.destroy();
  return detached;
}

export function toYStyle(style: Style): Y.Map<unknown> {
  const map = new Y.Map<unknown>();
  for (const [key, value] of Object.entries(style)) {
    if (value !== undefined) map.set(key, value);
  }
  return map;
}

export function toYSlide(slide: Slide): YSlide {
  const map = new Y.Map<unknown>();
  map.set('id', slide.id);
  map.set('elements', Y.Array.from(slide.elements.map(toYElement)));
  // Speaker notes are a plain string for now: nobody edits them concurrently in
  // this round. They become a Y.Text — with a TextHandle — alongside the
  // rich-text binding, which is the point at which it starts to matter.
  map.set('notes', slide.notes);
  map.set('children', Y.Array.from((slide.children ?? []).map(toYSlide)));
  if (slide.background) map.set('background', slide.background as Background);
  if (slide.transition) map.set('transition', slide.transition);
  if (slide.autoAnimate !== undefined) map.set('autoAnimate', slide.autoAnimate);
  return map;
}

/** Seed an empty document. Does nothing if the document already has slides. */
export function seedDoc(doc: Y.Doc, deck: Deck, origin: unknown): boolean {
  const slides = slidesArray(doc);
  if (slides.length > 0) return false;

  doc.transact(() => {
    const meta = metaMap(doc);
    for (const [key, value] of Object.entries(deck.meta)) meta.set(key, value);
    slides.insert(0, deck.slides.map(toYSlide));
  }, origin);
  return true;
}
