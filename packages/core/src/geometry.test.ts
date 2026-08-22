import { createElement, createSlide, LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@openslides/schema';
import { describe, expect, it } from 'vitest';
import { elementBounds, elementCorners, hitTest, selectionBounds, snapGuides } from './geometry.ts';

const box = (init: Parameters<typeof createElement<'shape'>>[1]) => createElement('shape', init);

describe('rotation', () => {
  it('rotates about the centre, not the origin', () => {
    const element = box({ x: 100, y: 100, w: 200, h: 100, rotation: 90 });
    const bounds = elementBounds(element);

    // A quarter turn swaps the extents around an unchanged centre.
    expect(bounds.x).toBeCloseTo(150, 6);
    expect(bounds.y).toBeCloseTo(50, 6);
    expect(bounds.w).toBeCloseTo(100, 6);
    expect(bounds.h).toBeCloseTo(200, 6);
  });

  it('keeps corners in TL, TR, BR, BL order', () => {
    const corners = elementCorners(box({ x: 0, y: 0, w: 10, h: 20, rotation: 0 }));
    expect(corners).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ]);
  });
});

describe('hitTest', () => {
  const element = box({ x: 100, y: 100, w: 200, h: 100, rotation: 45 });

  it('accepts a point inside the rotated shape', () => {
    expect(hitTest(element, { x: 200, y: 150 })).toBe(true);
  });

  it('rejects a corner of the bounding box that the shape no longer covers', () => {
    expect(hitTest(element, { x: 101, y: 101 })).toBe(false);
  });
});

describe('selectionBounds', () => {
  it('encloses every element', () => {
    const bounds = selectionBounds([
      box({ x: 0, y: 0, w: 10, h: 10 }),
      box({ x: 100, y: 50, w: 20, h: 20 }),
    ]);
    expect(bounds).toEqual({ x: 0, y: 0, w: 120, h: 70 });
  });
});

describe('snapGuides', () => {
  const slide = createSlide({
    elements: [box({ id: 'a', x: 100, y: 100, w: 200, h: 100 }), box({ id: 'b', x: 400, y: 0 })],
  });
  const canvas = { width: LOGICAL_WIDTH, height: LOGICAL_HEIGHT };

  it('offers the canvas edges and centre', () => {
    const guides = snapGuides(slide, canvas, ['a', 'b']);
    expect(guides.vertical).toEqual([0, 640, 1280]);
    expect(guides.horizontal).toEqual([0, 360, 720]);
  });

  it('offers the edges and centre of other elements', () => {
    const guides = snapGuides(slide, canvas, ['b']);
    expect(guides.vertical).toContain(100);
    expect(guides.vertical).toContain(200);
    expect(guides.vertical).toContain(300);
  });

  it('never snaps an element to itself', () => {
    const guides = snapGuides(slide, canvas, ['a']);
    expect(guides.vertical).not.toContain(200);
  });
});
