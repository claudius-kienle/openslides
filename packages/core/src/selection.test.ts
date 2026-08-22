import { createElement, createSlide, type Slide } from '@openslides/schema';
import { describe, expect, it } from 'vitest';
import { cycleSelection } from './selection.ts';

/**
 * Tab, as a pure function over a slide — the keyboard's way onto a canvas that
 * until now could only be reached with a pointer.
 */

function slideWith(elements: Parameters<typeof createElement<'shape'>>[1][]): Slide {
  return createSlide({ id: 's', elements: elements.map((init) => createElement('shape', init)) });
}

describe('cycleSelection', () => {
  const slide = slideWith([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);

  it('starts at the bottom of the z-order and at the top going backwards', () => {
    expect(cycleSelection(slide, [], 1)).toEqual(['a']);
    expect(cycleSelection(slide, [], -1)).toEqual(['c']);
  });

  it('walks in the order the elements are drawn', () => {
    expect(cycleSelection(slide, ['a'], 1)).toEqual(['b']);
    expect(cycleSelection(slide, ['b'], -1)).toEqual(['a']);
  });

  it('wraps rather than stopping, in both directions', () => {
    expect(cycleSelection(slide, ['c'], 1)).toEqual(['a']);
    expect(cycleSelection(slide, ['a'], -1)).toEqual(['c']);
  });

  it('skips a locked element, which nothing could do with it anyway', () => {
    const withLock = slideWith([{ id: 'a' }, { id: 'b', locked: true }, { id: 'c' }]);
    expect(cycleSelection(withLock, ['a'], 1)).toEqual(['c']);
  });

  it('treats a group as one stop, and leaves it whole', () => {
    const grouped = slideWith([
      { id: 'a' },
      { id: 'b', groupId: 'g' },
      { id: 'c', groupId: 'g' },
      { id: 'd' },
    ]);
    expect(cycleSelection(grouped, ['a'], 1)).toEqual(['b', 'c']);
    expect(cycleSelection(grouped, ['b', 'c'], 1)).toEqual(['d']);
  });

  it('has nowhere to go on an empty slide', () => {
    expect(cycleSelection(createSlide(), [], 1)).toEqual([]);
  });

  it('has nowhere to go when everything is locked', () => {
    expect(cycleSelection(slideWith([{ id: 'a', locked: true }]), [], 1)).toEqual([]);
  });
});
