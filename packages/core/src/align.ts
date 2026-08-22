import type { Element, Slide } from '@openslides/schema';
import { elementBounds, selectionBounds, type Rect } from './geometry.ts';
import type { DeckOp } from './ops.ts';

/**
 * Alignment and distribution, as pure geometry.
 *
 * Everything works on the rotation-aware bounding box from `geometry.ts`, so a
 * rotated element aligns by what you can see rather than by its untransformed
 * corner — and the offset is then applied to the stored `x`/`y`, which is the
 * only thing the document knows about.
 */

export type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export type DistributeAxis = 'horizontal' | 'vertical';

/**
 * Aligning to the selection's own bounds is what you want for several elements;
 * for a single element there is nothing to align against, so the caller passes
 * the canvas and it centres on the slide instead.
 */
export function alignOps(
  slide: Slide,
  elementIds: readonly string[],
  edge: AlignEdge,
  canvas: { width: number; height: number },
): DeckOp[] {
  const elements = selected(slide, elementIds);
  if (elements.length === 0) return [];

  const target: Rect =
    elements.length === 1 ? { x: 0, y: 0, w: canvas.width, h: canvas.height } : selectionBounds(elements);

  return elements.map((element) =>
    move(slide.id, element, offsetFor(edge, elementBounds(element), target)),
  );
}

interface Offset {
  dx?: number;
  dy?: number;
}

function offsetFor(edge: AlignEdge, bounds: Rect, target: Rect): Offset {
  switch (edge) {
    case 'left':
      return { dx: target.x - bounds.x };
    case 'center':
      return { dx: target.x + (target.w - bounds.w) / 2 - bounds.x };
    case 'right':
      return { dx: target.x + target.w - bounds.w - bounds.x };
    case 'top':
      return { dy: target.y - bounds.y };
    case 'middle':
      return { dy: target.y + (target.h - bounds.h) / 2 - bounds.y };
    case 'bottom':
      return { dy: target.y + target.h - bounds.h - bounds.y };
  }
}

/** Equal gaps between neighbours, with the outermost two left where they are. */
export function distributeOps(
  slide: Slide,
  elementIds: readonly string[],
  axis: DistributeAxis,
): DeckOp[] {
  const elements = selected(slide, elementIds);
  if (elements.length < 3) return [];

  const horizontal = axis === 'horizontal';
  const measured = elements
    .map((element) => ({ element, bounds: elementBounds(element) }))
    .sort((a, b) => (horizontal ? a.bounds.x - b.bounds.x : a.bounds.y - b.bounds.y));

  const first = measured[0]!;
  const last = measured[measured.length - 1]!;
  const span = horizontal
    ? last.bounds.x + last.bounds.w - first.bounds.x
    : last.bounds.y + last.bounds.h - first.bounds.y;
  const occupied = measured.reduce((total, m) => total + (horizontal ? m.bounds.w : m.bounds.h), 0);
  const gap = (span - occupied) / (measured.length - 1);

  const ops: DeckOp[] = [];
  let cursor = horizontal ? first.bounds.x : first.bounds.y;

  for (const { element, bounds } of measured) {
    const delta = cursor - (horizontal ? bounds.x : bounds.y);
    if (Math.abs(delta) > 1e-9) {
      ops.push(move(slide.id, element, horizontal ? { dx: delta } : { dy: delta }));
    }
    cursor += (horizontal ? bounds.w : bounds.h) + gap;
  }
  return ops;
}

/** Moves a selection by a fixed amount — arrow keys, and the nudge commands. */
export function nudgeOps(
  slide: Slide,
  elementIds: readonly string[],
  dx: number,
  dy: number,
): DeckOp[] {
  return selected(slide, elementIds).map((element) => move(slide.id, element, { dx, dy }));
}

function selected(slide: Slide, elementIds: readonly string[]): Element[] {
  return slide.elements.filter((el) => elementIds.includes(el.id) && !el.locked);
}

/**
 * `element.patch` carries absolute coordinates, so offsets are resolved against
 * the element's stored position here — in one place — rather than at each call
 * site. Note that the offset was computed from the *rotated* bounding box while
 * it is applied to the unrotated origin: that is correct, because rotation is
 * about the centre and a translation commutes with it.
 */
function move(slideId: string, element: Element, offset: Offset): DeckOp {
  return {
    kind: 'element.patch',
    slideId,
    elementId: element.id,
    patch: {
      ...(offset.dx !== undefined ? { x: element.x + offset.dx } : null),
      ...(offset.dy !== undefined ? { y: element.y + offset.dy } : null),
    },
  };
}
