import { createElement, createSlide } from '@openslides/schema';
import { describe, expect, it } from 'vitest';
import { applyOpsToDeck } from './ops.ts';
import { reorderOps, type ZMove } from './zorder.ts';
import { createDeck } from '@openslides/schema';

/**
 * Reordering emits a sequence of single moves, and each one shifts the indices
 * the next one refers to. These tests apply the ops rather than inspecting them,
 * which is the only way to catch that class of mistake.
 */
const ids = ['a', 'b', 'c', 'd'];

function move(selection: string[], direction: ZMove): string[] {
  const slide = createSlide({
    id: 's',
    elements: ids.map((id) => createElement('shape', { id })),
  });
  const deck = createDeck({ slides: [slide] });
  const next = applyOpsToDeck(deck, reorderOps(slide, selection, direction));
  return next.slides[0]?.elements.map((element) => element.id) ?? [];
}

describe('reorderOps', () => {
  it('brings a single element to the front', () => {
    expect(move(['a'], 'front')).toEqual(['b', 'c', 'd', 'a']);
  });

  it('sends a single element to the back', () => {
    expect(move(['d'], 'back')).toEqual(['d', 'a', 'b', 'c']);
  });

  it('keeps a multi-element selection in order when moving it to the front', () => {
    expect(move(['a', 'c'], 'front')).toEqual(['b', 'd', 'a', 'c']);
  });

  it('steps one place forward', () => {
    expect(move(['b'], 'forward')).toEqual(['a', 'c', 'b', 'd']);
  });

  it('steps one place backward', () => {
    expect(move(['c'], 'backward')).toEqual(['a', 'c', 'b', 'd']);
  });

  it('does nothing at the boundary', () => {
    expect(move(['d'], 'forward')).toEqual(ids);
    expect(move(['a'], 'backward')).toEqual(ids);
  });

  it('moves a contiguous run as a block', () => {
    expect(move(['b', 'c'], 'forward')).toEqual(['a', 'd', 'b', 'c']);
  });
});
