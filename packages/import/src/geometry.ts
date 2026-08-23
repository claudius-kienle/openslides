import type { Style } from '@openslides/schema';
import type { Computed, MeasuredNode, Rect } from './measurement.ts';

/**
 * Turning what the browser computed into what the schema stores.
 *
 * Pure functions over the recorded measurement, so every rule here is testable
 * without a browser — which matters, because these are the rules that decide
 * whether an imported slide looks like the deck it came from.
 */

/** `matrix(a, b, c, d, e, f)` -> rotation in degrees, or null if it is not a plain rotation. */
export function rotationOf(transform: string): number | null {
  if (!transform || transform === 'none') return 0;

  const match = transform.match(/^matrix\(([^)]+)\)$/);
  if (!match?.[1]) return null; // matrix3d, or something we should not guess at

  const parts = match[1].split(',').map((n) => Number(n.trim()));
  const [a, b, c, d] = parts;
  if (a === undefined || b === undefined || c === undefined || d === undefined) return null;

  // A pure rotation has equal scale on both axes and no skew.
  const scaleX = Math.hypot(a, b);
  const scaleY = Math.hypot(c, d);
  if (Math.abs(scaleX - 1) > 0.01 || Math.abs(scaleY - 1) > 0.01) return null;
  if (Math.abs(a * c + b * d) > 0.01) return null;

  return round(Math.atan2(b, a) * (180 / Math.PI));
}

/**
 * The box an element should occupy.
 *
 * Text uses the **content** box and stores `padding: 0`. The schema's padding
 * is a single scalar while CSS has four, and rather than approximate we fold
 * the insets into the geometry — which makes the glyphs land where they landed
 * in the source, by construction, and quietly dissolves the whole business of a
 * theme's `--ins-x` / `--ins-y`.
 *
 * Media keeps the border box, because `object-fit` is defined against it.
 */
export function boxFor(node: MeasuredNode, kind: 'text' | 'media'): Rect {
  const rect = kind === 'text' ? node.contentRect : node.rect;
  const rotation = rotationOf(node.computed.transform);

  // A rotated element's rect is its axis-aligned bounding box. The schema wants
  // the unrotated box plus an angle, so recover it about the same centre.
  if (rotation !== null && rotation !== 0 && node.offsetW > 0 && node.offsetH > 0) {
    return {
      x: round(rect.x + rect.w / 2 - node.offsetW / 2),
      y: round(rect.y + rect.h / 2 - node.offsetH / 2),
      w: node.offsetW,
      h: node.offsetH,
    };
  }

  return rect;
}

/**
 * Text clipped by its own box in the source stays clipped in openslides —
 * `.os-el__inner` is `overflow: hidden`. Growing the box to the scroll height
 * shows what the deck's author wrote, which is the friendlier default, and the
 * report says it happened.
 */
export function overflowsVertically(node: MeasuredNode): boolean {
  return node.clientH > 0 && node.scrollH > node.clientH + 1;
}

const TRANSPARENT = /^rgba\(0,\s*0,\s*0,\s*0\)$|^transparent$/;

export function styleFor(computed: Computed, fontSize: number): Style {
  const style: Style = {};

  if (fontSize > 0) style.fontSize = fontSize;

  const lineHeight = lineHeightRatio(computed.lineHeight, fontSize);
  if (lineHeight !== null) style.lineHeight = lineHeight;

  const letterSpacing = pxOrNull(computed.letterSpacing);
  if (letterSpacing !== null && letterSpacing !== 0) style.letterSpacing = letterSpacing;

  if (computed.color) style.color = computed.color;
  if (computed.fontFamily) style.fontFamily = computed.fontFamily;

  const weight = Number(computed.fontWeight);
  if (!Number.isNaN(weight) && weight !== 400) style.fontWeight = weight;
  if (computed.fontStyle === 'italic') style.fontStyle = 'italic';

  const align = alignOf(computed);
  if (align) style.align = align;

  const valign = valignOf(computed);
  if (valign) style.valign = valign;

  if (computed.backgroundColor && !TRANSPARENT.test(computed.backgroundColor)) {
    style.fill = computed.backgroundColor;
  }

  const radius = uniformPx(computed.borderRadius);
  if (radius !== null && radius > 0) style.radius = radius;

  if (computed.boxShadow && computed.boxShadow !== 'none') style.shadow = computed.boxShadow;

  return style;
}

/**
 * `lineHeight` must be a *ratio*, not pixels: it is in the `UNITLESS` set in
 * `packages/render/src/style.ts`, so a number there is emitted without a unit.
 * Storing `44` would mean "44 times the font size".
 */
export function lineHeightRatio(lineHeight: string, fontSize: number): number | null {
  if (!lineHeight || lineHeight === 'normal' || fontSize <= 0) return null;

  const px = pxOrNull(lineHeight);
  if (px === null) {
    const ratio = Number(lineHeight);
    return Number.isFinite(ratio) ? round(ratio) : null;
  }
  return round(px / fontSize);
}

function alignOf(computed: Computed): Style['align'] {
  const rtl = computed.direction === 'rtl';
  switch (computed.textAlign) {
    case 'center':
      return 'center';
    case 'right':
      return 'right';
    case 'justify':
      return 'justify';
    case 'start':
      return rtl ? 'right' : undefined;
    case 'end':
      return rtl ? undefined : 'right';
    case 'left':
      return undefined; // the deck default
    default:
      return undefined;
  }
}

/**
 * Vertical placement is not always the top.
 *
 * `.os-el__inner` is a flex column whose `justify-content` is what
 * `elementInnerStyle` drives from `valign`, so a source box that centres or
 * bottom-anchors its content — a title slide's `<h1>` commonly does — has to
 * say so or the words move on import.
 */
function valignOf(computed: Computed): Style['valign'] {
  if (computed.display.includes('flex')) {
    const column = computed.flexDirection.startsWith('column');
    const value = column ? computed.justifyContent : computed.alignItems;
    if (value === 'center') return 'middle';
    if (value === 'flex-end' || value === 'end') return 'bottom';
    return undefined;
  }

  if (computed.display === 'table-cell') {
    if (computed.verticalAlign === 'middle') return 'middle';
    if (computed.verticalAlign === 'bottom') return 'bottom';
  }

  return undefined;
}

export function fitFor(objectFit: string): 'cover' | 'contain' | 'fill' {
  if (objectFit === 'cover') return 'cover';
  if (objectFit === 'contain') return 'contain';
  return 'fill';
}

function pxOrNull(value: string): number | null {
  const match = /^(-?[\d.]+)px$/.exec(value.trim());
  return match?.[1] === undefined ? null : round(Number(match[1]));
}

function uniformPx(value: string): number | null {
  const parts = value.trim().split(/\s+/);
  if (parts.some((part) => part.includes('%'))) return null;

  const numbers = parts.map(pxOrNull);
  if (numbers.some((n) => n === null)) return null;

  const first = numbers[0];
  return numbers.every((n) => n === first) ? (first ?? null) : null;
}

export function round(n: number): number {
  return Math.round(n * 100) / 100;
}
