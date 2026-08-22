import type {
  CodeElement,
  Deck,
  DeckMeta,
  Element,
  IframeElement,
  ImageElement,
  ShapeElement,
  Slide,
  TextElement,
  VideoElement,
} from '@openslides/schema';

/**
 * The complete vocabulary for changing a deck.
 *
 * Every mutation in the application is expressed as one of these ops and handed
 * to a `DeckStore`. Nothing in the UI may reach into the underlying document
 * representation, which is what makes the CRDT replaceable: a new store only has
 * to interpret this union.
 *
 * Ops are intentionally coarse-grained *except* where merging demands otherwise
 * — see `ElementPatch`, whose per-field granularity is what lets two users drag
 * different elements, or resize and recolour the same one, without conflict.
 */

type PatchOf<T> = Partial<Omit<T, 'id' | 'type'>>;

/**
 * Note the absent `html`: rich text cannot survive coarse patching, so text
 * content moves through `DeckStore.textHandle()` instead. Excluding it here
 * makes that rule structural rather than a convention.
 */
export type ElementPatch = PatchOf<Omit<TextElement, 'html'>> &
  PatchOf<ImageElement> &
  PatchOf<ShapeElement> &
  PatchOf<CodeElement> &
  PatchOf<IframeElement> &
  PatchOf<VideoElement>;

/** `elements` and `children` are structural and move through their own ops. */
export type SlidePatch = Partial<Omit<Slide, 'id' | 'elements' | 'children'>>;

export type DeckOp =
  | { kind: 'meta.patch'; patch: Partial<Omit<DeckMeta, 'version'>> }
  | { kind: 'slide.insert'; index: number; slide: Slide }
  | { kind: 'slide.remove'; slideId: string }
  | { kind: 'slide.move'; from: number; to: number }
  | { kind: 'slide.patch'; slideId: string; patch: SlidePatch }
  | { kind: 'element.insert'; slideId: string; element: Element; index?: number }
  | { kind: 'element.remove'; slideId: string; elementId: string }
  | { kind: 'element.reorder'; slideId: string; from: number; to: number }
  | { kind: 'element.patch'; slideId: string; elementId: string; patch: ElementPatch };

export type DeckOpKind = DeckOp['kind'];

// ---------------------------------------------------------------------------
// reference reducer
// ---------------------------------------------------------------------------

/**
 * The reference semantics of every op, over plain JSON.
 *
 * This is not the production write path — `@openslides/store-yjs` applies ops to
 * Y types directly, so that concurrent edits merge. It exists so op semantics can
 * be unit-tested without a CRDT, and so store implementations have something
 * unambiguous to agree with.
 */
export function applyOpsToDeck(deck: Deck, ops: readonly DeckOp[]): Deck {
  return ops.reduce(applyOp, deck);
}

function applyOp(deck: Deck, op: DeckOp): Deck {
  switch (op.kind) {
    case 'meta.patch':
      return { ...deck, meta: { ...deck.meta, ...op.patch } };

    case 'slide.insert': {
      const slides = deck.slides.slice();
      slides.splice(clampIndex(op.index, slides.length), 0, op.slide);
      return { ...deck, slides };
    }

    case 'slide.remove':
      return { ...deck, slides: deck.slides.filter((s) => s.id !== op.slideId) };

    case 'slide.move':
      return { ...deck, slides: moveItem(deck.slides, op.from, op.to) };

    case 'slide.patch':
      return mapSlide(deck, op.slideId, (slide) => ({ ...slide, ...op.patch }));

    case 'element.insert':
      return mapSlide(deck, op.slideId, (slide) => {
        const elements = slide.elements.slice();
        elements.splice(clampIndex(op.index ?? elements.length, elements.length), 0, op.element);
        return { ...slide, elements };
      });

    case 'element.remove':
      return mapSlide(deck, op.slideId, (slide) => ({
        ...slide,
        elements: slide.elements.filter((el) => el.id !== op.elementId),
      }));

    case 'element.reorder':
      return mapSlide(deck, op.slideId, (slide) => ({
        ...slide,
        elements: moveItem(slide.elements, op.from, op.to),
      }));

    case 'element.patch':
      return mapSlide(deck, op.slideId, (slide) => ({
        ...slide,
        elements: slide.elements.map((el) =>
          el.id === op.elementId ? mergeElement(el, op.patch) : el,
        ),
      }));
  }
}

/**
 * `style` merges key-by-key rather than being replaced wholesale — recolouring
 * must not clobber a concurrent font change. Every store must match this.
 */
function mergeElement(el: Element, patch: ElementPatch): Element {
  const { style, ...rest } = patch;
  return {
    ...el,
    ...rest,
    ...(style ? { style: { ...el.style, ...style } } : null),
  } as Element;
}

function mapSlide(deck: Deck, slideId: string, fn: (slide: Slide) => Slide): Deck {
  return { ...deck, slides: deck.slides.map((s) => (s.id === slideId ? fn(s) : s)) };
}

function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = items.slice();
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return next;
  next.splice(clampIndex(to, next.length), 0, moved);
  return next;
}

function clampIndex(index: number, length: number): number {
  return Math.max(0, Math.min(index, length));
}
