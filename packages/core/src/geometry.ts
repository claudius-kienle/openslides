import type { Element, Slide } from '@openslides/schema';

/**
 * Rotation-aware geometry in logical pixels.
 *
 * Pure functions only: no DOM, no library types. The editor's transform library
 * (currently react-moveable) computes its own drag maths in screen space; this
 * module is what everything else — hit testing, snapping, selection bounds,
 * alignment — is built from, so replacing that library never touches it.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** An element's unrotated box. */
export function elementRect(el: Element): Rect {
  return { x: el.x, y: el.y, w: el.w, h: el.h };
}

export function rectCenter(rect: Rect): Point {
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

export function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function rotatePoint(point: Point, origin: Point, degrees: number): Point {
  if (degrees === 0) return point;
  const rad = toRadians(degrees);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  return {
    x: origin.x + dx * cos - dy * sin,
    y: origin.y + dx * sin + dy * cos,
  };
}

/** Corners in TL, TR, BR, BL order, with the element's rotation applied. */
export function elementCorners(el: Element): [Point, Point, Point, Point] {
  const rect = elementRect(el);
  const center = rectCenter(rect);
  const corners: Point[] = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.w, y: rect.y },
    { x: rect.x + rect.w, y: rect.y + rect.h },
    { x: rect.x, y: rect.y + rect.h },
  ];
  return corners.map((p) => rotatePoint(p, center, el.rotation)) as [Point, Point, Point, Point];
}

export function boundsOfPoints(points: readonly Point[]): Rect {
  if (points.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/** Axis-aligned bounding box of a rotated element. */
export function elementBounds(el: Element): Rect {
  return el.rotation === 0 ? elementRect(el) : boundsOfPoints(elementCorners(el));
}

/** Axis-aligned bounding box enclosing a selection. */
export function selectionBounds(elements: readonly Element[]): Rect {
  return boundsOfPoints(elements.flatMap((el) => elementCorners(el)));
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** True when `point` falls inside the element, accounting for its rotation. */
export function hitTest(el: Element, point: Point): boolean {
  const rect = elementRect(el);
  const local = rotatePoint(point, rectCenter(rect), -el.rotation);
  return (
    local.x >= rect.x && local.x <= rect.x + rect.w && local.y >= rect.y && local.y <= rect.y + rect.h
  );
}

/** Topmost element at a point — later in the array paints on top, so search back to front. */
export function elementAt(slide: Slide, point: Point): Element | undefined {
  for (let i = slide.elements.length - 1; i >= 0; i--) {
    const el = slide.elements[i];
    if (el && !el.locked && hitTest(el, point)) return el;
  }
  return undefined;
}

export interface SnapGuides {
  vertical: number[];
  horizontal: number[];
}

/**
 * Snap lines to offer while dragging: the canvas edges and centre, plus the
 * edges and centres of every element that is not itself being dragged.
 */
export function snapGuides(
  slide: Slide,
  canvas: { width: number; height: number },
  excludeIds: readonly string[] = [],
): SnapGuides {
  const vertical = [0, canvas.width / 2, canvas.width];
  const horizontal = [0, canvas.height / 2, canvas.height];

  for (const el of slide.elements) {
    if (excludeIds.includes(el.id)) continue;
    const b = elementBounds(el);
    vertical.push(b.x, b.x + b.w / 2, b.x + b.w);
    horizontal.push(b.y, b.y + b.h / 2, b.y + b.h);
  }

  return { vertical: dedupe(vertical), horizontal: dedupe(horizontal) };
}

function dedupe(values: number[]): number[] {
  return [...new Set(values.map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b);
}
