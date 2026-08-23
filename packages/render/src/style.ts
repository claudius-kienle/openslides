import type { Background, Element, Style } from '@openslides/schema';

/**
 * Style records, in camelCase so React can consume them as a `style` prop
 * unchanged, and `cssText` can serialise the very same object for the HTML
 * renderer. Both consumers therefore read from one implementation — parity is
 * not something to keep in sync, there is only one thing.
 */
export type StyleRecord = Record<string, string | number | undefined>;

/** CSS properties that must not have `px` appended. */
const UNITLESS = new Set([
  'opacity',
  'zIndex',
  'fontWeight',
  'lineHeight',
  'flexGrow',
  'flexShrink',
  'order',
]);

export function cssText(style: StyleRecord): string {
  return Object.entries(style)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([prop, value]) => `${kebab(prop)}:${cssValue(prop, value as string | number)}`)
    .join(';');
}

function kebab(prop: string): string {
  return prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

function cssValue(prop: string, value: string | number): string {
  return typeof value === 'number' && !UNITLESS.has(prop) ? `${value}px` : String(value);
}

/**
 * The element's frame: where it sits on the 1280×720 logical canvas.
 *
 * This is the function the whole parity guarantee rests on. `transform-origin`
 * is left at its default (the centre) in `deck.css`, so rotation means the same
 * thing in both renderers.
 */
export function elementFrameStyle(el: Element): StyleRecord {
  return {
    left: el.x,
    top: el.y,
    width: el.w,
    height: el.h,
    transform: el.rotation === 0 ? undefined : `rotate(${el.rotation}deg)`,
    opacity: el.opacity === 1 ? undefined : el.opacity,
  };
}

/** Presentational styling applied to the box inside the frame. */
export function elementInnerStyle(style: Style): StyleRecord {
  return {
    background: style.fill,
    borderRadius: style.radius,
    boxShadow: style.shadow,
    padding: style.padding,
    // Borders are drawn inside the frame — `box-sizing: border-box` in deck.css
    // keeps a stroke from inflating the element's measured size.
    border: style.stroke ? `${style.strokeWidth ?? 1}px solid ${style.stroke}` : undefined,

    color: style.color,
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    fontStyle: style.fontStyle,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing,
    textAlign: style.align,
    justifyContent: verticalAlign(style.valign),
  };
}

function verticalAlign(valign: Style['valign']): string | undefined {
  if (valign === 'middle') return 'center';
  if (valign === 'bottom') return 'flex-end';
  if (valign === 'top') return 'flex-start';
  return undefined;
}

/**
 * Slide backgrounds are painted as ordinary CSS on the slide box rather than
 * through reveal's `data-background-*` attributes. Reveal renders those in a
 * separate full-viewport layer, which would not line up with the editor's
 * 1280×720 stage; inline CSS is identical in both renderers by construction.
 * The cost is reveal's background transitions, which we do not use.
 */
export function slideBackgroundStyle(background: Background | undefined): StyleRecord {
  if (!background) return {};
  switch (background.type) {
    // Painting nothing, which is different from inheriting the deck's master —
    // that distinction is resolved before this function is reached.
    case 'none':
      return {};
    case 'color':
      return { background: background.color };
    case 'gradient':
      return { background: background.gradient };
    case 'image':
      return {
        backgroundImage: `url("${background.src}")`,
        backgroundSize: background.size ?? 'cover',
        backgroundPosition: background.position ?? 'center',
        backgroundRepeat: 'no-repeat',
      };
    case 'layers': {
      // Four parallel comma-separated lists, in CSS's own order — the first
      // layer paints on top. Every part is defaulted rather than omitted,
      // because CSS repeats a short list to fill a long one and a missing
      // `no-repeat` would tile a corner logo across the slide.
      const { layers } = background;
      if (layers.length === 0) return background.color ? { background: background.color } : {};

      return {
        ...(background.color ? { backgroundColor: background.color } : null),
        backgroundImage: layers.map((layer) => `url("${layer.src}")`).join(', '),
        backgroundSize: layers.map((layer) => layer.size || 'auto').join(', '),
        backgroundPosition: layers.map((layer) => layer.position || '0% 0%').join(', '),
        backgroundRepeat: layers.map((layer) => layer.repeat || 'no-repeat').join(', '),
      };
    }
    case 'video':
      // The <video> itself is emitted by the slide renderer; the box stays black
      // so letterboxing matches in both renderers.
      return { background: '#000' };
  }
}
