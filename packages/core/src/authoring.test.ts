import { createDeck, createElement, createSlide, type Slide } from '@openslides/schema';
import { describe, expect, it } from 'vitest';
import { alignOps, distributeOps, nudgeOps } from './align.ts';
import { duplicateOps, parseClipboard, pasteOps, serializeSelection } from './clipboard.ts';
import { addFragmentOps, fragmentSteps, removeFragmentOps, setFragmentOrderOps } from './fragments.ts';
import { canUngroup, expandSelection, groupOps, ungroupOps } from './groups.ts';
import { applyOpsToDeck, type DeckOp } from './ops.ts';

/**
 * The authoring commands are pure functions over a slide, which is the whole
 * point of putting them here rather than in the editor: they are tested by
 * applying the ops they emit, not by inspecting them.
 */

const canvas = { width: 1280, height: 720 };

function slideWith(elements: Parameters<typeof createElement<'shape'>>[1][]): Slide {
  return createSlide({ id: 's', elements: elements.map((init) => createElement('shape', init)) });
}

function run(slide: Slide, ops: DeckOp[]): Slide {
  const next = applyOpsToDeck(createDeck({ slides: [slide] }), ops);
  return next.slides[0]!;
}

describe('groups', () => {
  const slide = slideWith([
    { id: 'a', groupId: 'g1' },
    { id: 'b', groupId: 'g1' },
    { id: 'c' },
  ]);

  it('selecting one member selects the whole group', () => {
    expect(expandSelection(slide, ['a'])).toEqual(['a', 'b']);
  });

  it('leaves an ungrouped element alone', () => {
    expect(expandSelection(slide, ['c'])).toEqual(['c']);
  });

  it('returns ids in document order, whatever order they were selected in', () => {
    expect(expandSelection(slide, ['c', 'b'])).toEqual(['a', 'b', 'c']);
  });

  it('absorbs an existing group when grouping a wider selection', () => {
    const grouped = run(slide, groupOps(slide, ['a', 'c']));
    const groupIds = new Set(grouped.elements.map((el) => el.groupId));
    expect(groupIds.size).toBe(1);
    expect([...groupIds][0]).toBeTypeOf('string');
  });

  it('ungroups by deleting the key rather than blanking it', () => {
    const ungrouped = run(slide, ungroupOps(slide, ['a']));
    expect(ungrouped.elements[0]?.groupId).toBeUndefined();
    expect(ungrouped.elements[1]?.groupId).toBeUndefined();
    expect(canUngroup(ungrouped, ['a'])).toBe(false);
  });

  it('refuses to group a single element', () => {
    expect(groupOps(slide, ['c'])).toEqual([]);
  });
});

describe('align', () => {
  const slide = slideWith([
    { id: 'a', x: 0, y: 0, w: 100, h: 100 },
    { id: 'b', x: 200, y: 50, w: 50, h: 50 },
  ]);

  it('aligns to the selection bounds when several are selected', () => {
    const aligned = run(slide, alignOps(slide, ['a', 'b'], 'left', canvas));
    expect(aligned.elements.map((el) => el.x)).toEqual([0, 0]);
  });

  it('centres a lone element on the canvas instead', () => {
    const aligned = run(slide, alignOps(slide, ['b'], 'center', canvas));
    expect(aligned.elements[1]?.x).toBe(615);
  });

  it('aligns a rotated element by what you can see', () => {
    // A 90° turn makes this 100 wide and 200 tall around an unchanged centre.
    const rotated = slideWith([{ id: 'r', x: 100, y: 100, w: 200, h: 100, rotation: 90 }]);
    const aligned = run(rotated, alignOps(rotated, ['r'], 'left', canvas));
    const element = aligned.elements[0]!;
    // Visible left edge lands on 0, so the stored x sits where the box needs it.
    expect(element.x + (element.w - element.h) / 2).toBeCloseTo(0, 6);
  });

  it('skips locked elements', () => {
    const locked = slideWith([{ id: 'a', x: 10, locked: true }]);
    expect(alignOps(locked, ['a'], 'left', canvas)).toEqual([]);
  });
});

describe('distribute', () => {
  it('leaves the outer two and equalises the gaps', () => {
    const slide = slideWith([
      { id: 'a', x: 0, w: 100 },
      { id: 'b', x: 120, w: 100 },
      { id: 'c', x: 400, w: 100 },
    ]);
    const spread = run(slide, distributeOps(slide, ['a', 'b', 'c'], 'horizontal'));
    const xs = spread.elements.map((el) => el.x);
    expect(xs[0]).toBe(0);
    expect(xs[2]).toBe(400);
    expect(xs[1]! - xs[0]! - 100).toBeCloseTo(xs[2]! - xs[1]! - 100, 6);
  });

  it('needs three elements to mean anything', () => {
    const slide = slideWith([{ id: 'a' }, { id: 'b' }]);
    expect(distributeOps(slide, ['a', 'b'], 'horizontal')).toEqual([]);
  });
});

describe('nudge', () => {
  it('moves by a delta, in logical pixels', () => {
    const slide = slideWith([{ id: 'a', x: 10, y: 20 }]);
    const moved = run(slide, nudgeOps(slide, ['a'], -5, 3));
    expect(moved.elements[0]).toMatchObject({ x: 5, y: 23 });
  });
});

describe('clipboard', () => {
  const slide = slideWith([
    { id: 'a', x: 10, y: 10, groupId: 'g1' },
    { id: 'b', x: 20, y: 20, groupId: 'g1' },
    { id: 'c', x: 30, y: 30 },
  ]);

  it('round-trips through a string', () => {
    const elements = parseClipboard(serializeSelection(slide, ['c']));
    expect(elements).toHaveLength(1);
    expect(elements?.[0]).toMatchObject({ id: 'c', x: 30 });
  });

  it('copies whole groups', () => {
    expect(parseClipboard(serializeSelection(slide, ['a']))).toHaveLength(2);
  });

  it('ignores anything that is not ours', () => {
    expect(parseClipboard('not json')).toBeNull();
    expect(parseClipboard('{"kind":"something-else"}')).toBeNull();
    expect(parseClipboard(JSON.stringify({ kind: 'openslides/elements', version: 1, elements: [{}] }))).toBeNull();
  });

  it('pastes copies with fresh ids, offset from the original', () => {
    const elements = parseClipboard(serializeSelection(slide, ['c']))!;
    const { ops, elementIds } = pasteOps(slide, elements);
    const pasted = run(slide, ops);

    expect(pasted.elements).toHaveLength(4);
    expect(elementIds[0]).not.toBe('c');
    expect(pasted.elements[3]).toMatchObject({ x: 50, y: 50 });
  });

  it('gives a pasted group its own identity rather than joining the original', () => {
    const elements = parseClipboard(serializeSelection(slide, ['a']))!;
    const pasted = run(slide, pasteOps(slide, elements).ops);

    const groupIds = new Set(pasted.elements.map((el) => el.groupId).filter(Boolean));
    expect(groupIds.size).toBe(2);
    expect(pasted.elements[3]?.groupId).toBe(pasted.elements[4]?.groupId);
  });

  it('duplicates the current selection, groups included', () => {
    const duplicated = run(slide, duplicateOps(slide, ['a']).ops);
    expect(duplicated.elements).toHaveLength(5);
  });
});

describe('fragments', () => {
  const slide = createSlide({
    id: 's',
    elements: [
      createElement('shape', { id: 'a', fragment: { index: 0, effect: 'fade-in' } }),
      createElement('shape', { id: 'b', fragment: { index: 2, effect: 'fade-up' } }),
      createElement('shape', { id: 'c', fragment: { index: 2, effect: 'fade-in' } }),
      createElement('shape', { id: 'd' }),
    ],
  });

  it('groups elements that share a step', () => {
    expect(fragmentSteps(slide)).toEqual([
      { index: 0, elementIds: ['a'] },
      { index: 2, elementIds: ['b', 'c'] },
    ]);
  });

  it('renumbers densely when the order is rewritten', () => {
    const steps = fragmentSteps(slide).slice().reverse();
    const reordered = run(slide, setFragmentOrderOps(slide, steps));
    expect(fragmentSteps(reordered).map((s) => s.index)).toEqual([0, 1]);
    expect(fragmentSteps(reordered)[0]?.elementIds).toEqual(['b', 'c']);
  });

  it('keeps each element its own effect when reordering', () => {
    const reordered = run(slide, setFragmentOrderOps(slide, fragmentSteps(slide).slice().reverse()));
    expect(reordered.elements[1]?.fragment?.effect).toBe('fade-up');
  });

  it('appends a new element as the final step', () => {
    const appended = run(slide, addFragmentOps(slide, ['d'], 'grow'));
    expect(appended.elements[3]?.fragment).toEqual({ index: 2, effect: 'grow' });
  });

  it('closes the gap when a step is removed', () => {
    const removed = run(slide, removeFragmentOps(slide, ['a']));
    expect(fragmentSteps(removed)).toEqual([{ index: 0, elementIds: ['b', 'c'] }]);
  });
});
