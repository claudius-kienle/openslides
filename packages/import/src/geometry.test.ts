import { describe, expect, it } from 'vitest';
import { boxFor, fitFor, lineHeightRatio, overflowsVertically, rotationOf, styleFor } from './geometry.ts';
import type { Computed, MeasuredNode } from './measurement.ts';

const computed = (overrides: Partial<Computed> = {}): Computed => ({
  display: 'block',
  position: 'static',
  visibility: 'visible',
  opacity: '1',
  color: 'rgb(15, 23, 42)',
  backgroundColor: 'rgba(0, 0, 0, 0)',
  backgroundImage: 'none',
  backgroundPosition: '0% 0%',
  backgroundSize: 'auto',
  backgroundRepeat: 'repeat',
  fontFamily: 'Inter, sans-serif',
  fontSize: '32px',
  fontStyle: 'normal',
  fontWeight: '400',
  lineHeight: 'normal',
  letterSpacing: 'normal',
  textAlign: 'start',
  textDecorationLine: 'none',
  direction: 'ltr',
  writingMode: 'horizontal-tb',
  transform: 'none',
  objectFit: 'fill',
  alignItems: 'normal',
  justifyContent: 'normal',
  flexDirection: 'row',
  verticalAlign: 'baseline',
  zIndex: 'auto',
  borderRadius: '0px',
  boxShadow: 'none',
  overflowY: 'visible',
  ...overrides,
});

const node = (overrides: Partial<MeasuredNode> = {}): MeasuredNode => ({
  tag: 'div',
  className: '',
  rect: { x: 10, y: 20, w: 300, h: 100 },
  contentRect: { x: 18, y: 26, w: 284, h: 88 },
  clientRects: 1,
  offsetW: 300,
  offsetH: 100,
  scrollH: 88,
  clientH: 88,
  effectiveOpacity: 1,
  computed: computed(),
  innerHTML: '<p>hi</p>',
  text: 'hi',
  hasMedia: false,
  children: [],
  ...overrides,
});

describe('rotationOf', () => {
  it('reads a plain rotation', () => {
    expect(rotationOf('none')).toBe(0);
    // 90 degrees clockwise
    expect(rotationOf('matrix(0, 1, -1, 0, 0, 0)')).toBe(90);
    expect(rotationOf('matrix(1, 0, 0, 1, 5, 5)')).toBe(0);
  });

  /** A scale or skew has no schema representation, and guessing would be wrong. */
  it('refuses anything that is not a plain rotation', () => {
    expect(rotationOf('matrix(2, 0, 0, 2, 0, 0)')).toBeNull();
    expect(rotationOf('matrix(1, 0, 0.5, 1, 0, 0)')).toBeNull();
    expect(rotationOf('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)')).toBeNull();
  });
});

describe('boxFor', () => {
  /**
   * Text takes the content box and stores no padding. The schema has one
   * padding scalar where CSS has four, so folding the insets into the geometry
   * puts the glyphs where they were rather than approximating the box.
   */
  it('gives text the content box and media the border box', () => {
    expect(boxFor(node(), 'text')).toEqual({ x: 18, y: 26, w: 284, h: 88 });
    expect(boxFor(node(), 'media')).toEqual({ x: 10, y: 20, w: 300, h: 100 });
  });

  /** A rotated element reports its bounding box; the schema wants the real one. */
  it('recovers the unrotated box about the same centre', () => {
    const rotated = node({
      computed: computed({ transform: 'matrix(0, 1, -1, 0, 0, 0)' }),
      rect: { x: 100, y: 100, w: 100, h: 300 },
      offsetW: 300,
      offsetH: 100,
    });

    expect(boxFor(rotated, 'media')).toEqual({ x: 0, y: 200, w: 300, h: 100 });
  });
});

describe('lineHeightRatio', () => {
  /**
   * `lineHeight` is in the `UNITLESS` set in `packages/render/src/style.ts`, so
   * a pixel number stored here would be emitted as a multiplier — `44` would
   * mean 44 times the font size.
   */
  it('converts pixels to a ratio', () => {
    expect(lineHeightRatio('40px', 32)).toBe(1.25);
    expect(lineHeightRatio('1.5', 32)).toBe(1.5);
  });

  it('has no answer for normal, and says so', () => {
    expect(lineHeightRatio('normal', 32)).toBeNull();
    expect(lineHeightRatio('40px', 0)).toBeNull();
  });
});

describe('styleFor', () => {
  it('keeps only what differs from the deck default', () => {
    expect(styleFor(computed(), 32)).toEqual({
      fontSize: 32,
      color: 'rgb(15, 23, 42)',
      fontFamily: 'Inter, sans-serif',
    });
  });

  it('carries weight, style, alignment and fill', () => {
    const style = styleFor(
      computed({
        fontWeight: '700',
        fontStyle: 'italic',
        textAlign: 'center',
        backgroundColor: 'rgb(255, 0, 0)',
        borderRadius: '8px',
      }),
      24,
    );

    expect(style).toMatchObject({
      fontWeight: 700,
      fontStyle: 'italic',
      align: 'center',
      fill: 'rgb(255, 0, 0)',
      radius: 8,
    });
  });

  /**
   * `.os-el__inner` is a flex column whose `justify-content` comes from
   * `valign`, so a box that centres or bottom-anchors its content has to say
   * so — a title slide's heading commonly does, and it moves if we assume top.
   */
  it('reads vertical alignment out of flex', () => {
    expect(styleFor(computed({ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }), 32).valign).toBe(
      'bottom',
    );
    expect(styleFor(computed({ display: 'flex', alignItems: 'center' }), 32).valign).toBe('middle');
    expect(styleFor(computed(), 32).valign).toBeUndefined();
  });

  it('does not invent a radius from mismatched corners', () => {
    expect(styleFor(computed({ borderRadius: '8px 4px' }), 32).radius).toBeUndefined();
    expect(styleFor(computed({ borderRadius: '50%' }), 32).radius).toBeUndefined();
  });
});

describe('overflowsVertically', () => {
  it('notices text taller than its box', () => {
    expect(overflowsVertically(node({ scrollH: 200, clientH: 88 }))).toBe(true);
    expect(overflowsVertically(node())).toBe(false);
  });
});

describe('fitFor', () => {
  it('maps object-fit, falling back to fill', () => {
    expect(fitFor('cover')).toBe('cover');
    expect(fitFor('contain')).toBe('contain');
    expect(fitFor('scale-down')).toBe('fill');
  });
});
