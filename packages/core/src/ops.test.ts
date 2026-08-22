import { createDeck, createElement, createSlide } from '@openslides/schema';
import { describe, expect, it } from 'vitest';
import { applyOpsToDeck } from './ops.ts';

/**
 * These are the reference semantics every `DeckStore` has to reproduce, so they
 * are worth pinning down precisely — `yjs-store.test.ts` asserts the Yjs
 * implementation agrees with this reducer op for op.
 */

const deck = () =>
  createDeck({
    slides: [
      createSlide({
        id: 'slide-1',
        elements: [
          createElement('shape', { id: 'a', x: 0, y: 0, style: { fill: 'red', fontSize: 20 } }),
          createElement('text', { id: 'b', x: 10, y: 10 }),
        ],
      }),
    ],
  });

describe('element.patch', () => {
  it('merges style key by key instead of replacing it', () => {
    const next = applyOpsToDeck(deck(), [
      { kind: 'element.patch', slideId: 'slide-1', elementId: 'a', patch: { style: { fill: 'blue' } } },
    ]);

    const element = next.slides[0]?.elements[0];
    expect(element?.style).toEqual({ fill: 'blue', fontSize: 20 });
  });

  it('leaves other elements untouched, by identity', () => {
    const before = deck();
    const after = applyOpsToDeck(before, [
      { kind: 'element.patch', slideId: 'slide-1', elementId: 'a', patch: { x: 99 } },
    ]);

    expect(after.slides[0]?.elements[0]?.x).toBe(99);
    expect(after.slides[0]?.elements[1]).toBe(before.slides[0]?.elements[1]);
  });

  it('ignores an element that is not there', () => {
    const before = deck();
    const after = applyOpsToDeck(before, [
      { kind: 'element.patch', slideId: 'slide-1', elementId: 'nope', patch: { x: 1 } },
    ]);
    expect(after.slides[0]?.elements.map((e) => e.x)).toEqual([0, 10]);
  });
});

describe('structural ops', () => {
  it('inserts an element at an index, clamping out-of-range values', () => {
    const element = createElement('shape', { id: 'c' });
    const next = applyOpsToDeck(deck(), [
      { kind: 'element.insert', slideId: 'slide-1', element, index: 99 },
    ]);
    expect(next.slides[0]?.elements.map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });

  it('reorders elements, which is what z-order means', () => {
    const next = applyOpsToDeck(deck(), [
      { kind: 'element.reorder', slideId: 'slide-1', from: 0, to: 1 },
    ]);
    expect(next.slides[0]?.elements.map((e) => e.id)).toEqual(['b', 'a']);
  });

  it('applies a batch in order', () => {
    const next = applyOpsToDeck(deck(), [
      { kind: 'element.patch', slideId: 'slide-1', elementId: 'a', patch: { x: 1 } },
      { kind: 'element.patch', slideId: 'slide-1', elementId: 'a', patch: { x: 2 } },
      { kind: 'element.remove', slideId: 'slide-1', elementId: 'b' },
    ]);
    expect(next.slides[0]?.elements).toHaveLength(1);
    expect(next.slides[0]?.elements[0]?.x).toBe(2);
  });

  it('moves slides', () => {
    const start = createDeck({
      slides: [createSlide({ id: 's1' }), createSlide({ id: 's2' }), createSlide({ id: 's3' })],
    });
    const next = applyOpsToDeck(start, [{ kind: 'slide.move', from: 0, to: 2 }]);
    expect(next.slides.map((s) => s.id)).toEqual(['s2', 's3', 's1']);
  });
});
