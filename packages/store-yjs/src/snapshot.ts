import { fragmentToHTML } from '@openslides/richtext';
import type { Background, Deck, DeckMeta, Element, Slide, Style } from '@openslides/schema';
import { DEFAULT_META } from '@openslides/schema';
import * as Y from 'yjs';
import {
  elementsArray,
  metaMap,
  slidesArray,
  styleMap,
  TEXT_CONTENT_KEY,
  textFragment,
  type YElement,
  type YSlide,
} from './y-shapes.ts';

/**
 * Materialises the Yjs document into the plain JSON the rest of the application
 * reads.
 *
 * Results are cached per Y type and invalidated from the bottom up, so a
 * snapshot after a single element move re-creates that element, its slide and
 * the deck — and returns the *same object references* for everything else. That
 * structural sharing is what lets React skip re-rendering untouched slides
 * without the editor knowing anything about how the document is stored.
 */

type AnyYType = Y.AbstractType<unknown>;

export class SnapshotCache {
  private readonly cache = new WeakMap<AnyYType, unknown>();

  read<T>(type: AnyYType, compute: () => T): T {
    const hit = this.cache.get(type);
    if (hit !== undefined) return hit as T;
    const value = compute();
    this.cache.set(type, value);
    return value;
  }

  /** Invalidate a changed type and every ancestor whose snapshot embedded it. */
  invalidate(type: AnyYType): void {
    let current: AnyYType | null = type;
    while (current) {
      this.cache.delete(current);
      current = (current.parent as AnyYType | null) ?? null;
    }
  }

}

/**
 * The top-level object is deliberately *not* cached here: it spans two
 * independent root types (`meta` and `slides`), so no single type's
 * invalidation covers it. The store memoises the result instead, and clears
 * that memo once per transaction — which is also what keeps `getSnapshot()`
 * reference-stable for `useSyncExternalStore`.
 */
export function readDeck(doc: Y.Doc, cache: SnapshotCache): Deck {
  return {
    meta: readMeta(doc, cache),
    slides: slidesArray(doc)
      .toArray()
      .map((slide) => readSlide(slide, cache)),
  };
}

function readMeta(doc: Y.Doc, cache: SnapshotCache): DeckMeta {
  const map = metaMap(doc);
  return cache.read(map as AnyYType, () => ({
    ...DEFAULT_META,
    ...(map.toJSON() as Partial<DeckMeta>),
  }));
}

function readSlide(slide: YSlide, cache: SnapshotCache): Slide {
  return cache.read(slide as AnyYType, () => {
    const children = slide.get('children') as Y.Array<YSlide> | undefined;
    return {
      id: slide.get('id') as string,
      elements: readElements(slide, cache),
      notes: (slide.get('notes') as string | undefined) ?? '',
      background: slide.get('background') as Background | undefined,
      transition: slide.get('transition') as Slide['transition'],
      autoAnimate: slide.get('autoAnimate') as boolean | undefined,
      children: children ? children.toArray().map((child) => readSlide(child, cache)) : [],
    };
  });
}

function readElements(slide: YSlide, cache: SnapshotCache): Element[] {
  const elements = elementsArray(slide);
  return cache.read(elements as AnyYType, () =>
    elements.toArray().map((element) => readElement(element, cache)),
  );
}

function readElement(element: YElement, cache: SnapshotCache): Element {
  return cache.read(element as AnyYType, () => {
    const { [TEXT_CONTENT_KEY]: _content, ...json } = element.toJSON() as Record<string, unknown>;
    const fragment = textFragment(element);

    return {
      ...json,
      // Derived, never stored: one representation of the text, so there is
      // nothing to keep in sync and nothing that can go stale.
      ...(fragment ? { html: readHTML(fragment, cache) } : null),
      style: readStyle(element, cache),
    } as Element;
  });
}

/**
 * Serialising a fragment costs real work, so it is cached like everything else —
 * invalidated by the same bottom-up walk when someone types into it.
 */
function readHTML(fragment: Y.XmlFragment, cache: SnapshotCache): string {
  return cache.read(fragment as AnyYType, () => fragmentToHTML(fragment));
}

function readStyle(element: YElement, cache: SnapshotCache): Style {
  const style = styleMap(element);
  return cache.read(style as AnyYType, () => style.toJSON() as Style);
}
