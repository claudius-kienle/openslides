import { applyOpsToDeck, type DeckOp } from '@openslides/core';
import { createDeck, createElement, createSlide, type Deck } from '@openslides/schema';
import { describe, expect, it } from 'vitest';
import { createYjsDeckStore } from './yjs-store.ts';

/**
 * The store contract.
 *
 * `applyOpsToDeck` in `@openslides/core` defines what each op means; this file
 * asserts the Yjs implementation agrees with it. That equivalence is the whole
 * basis for treating the CRDT as replaceable — a second implementation is
 * correct exactly when it passes this.
 */

function fixture(): Deck {
  return createDeck({
    meta: { title: 'Contract' },
    slides: [
      createSlide({
        id: 's1',
        elements: [
          createElement('shape', { id: 'a', x: 0, y: 0, style: { fill: 'red', fontSize: 20 } }),
          createElement('text', { id: 'b', x: 10, y: 10 }),
        ],
      }),
      createSlide({ id: 's2' }),
    ],
  });
}

function agreesWithReducer(ops: DeckOp[]): void {
  const store = createYjsDeckStore({ initial: fixture() });
  try {
    store.apply(ops);
    expect(store.getSnapshot()).toEqual(applyOpsToDeck(fixture(), ops));
  } finally {
    store.destroy();
  }
}

describe('matches the reference reducer', () => {
  it('patches an element field', () => {
    agreesWithReducer([{ kind: 'element.patch', slideId: 's1', elementId: 'a', patch: { x: 42 } }]);
  });

  it('merges style key by key', () => {
    agreesWithReducer([
      { kind: 'element.patch', slideId: 's1', elementId: 'a', patch: { style: { fill: 'blue' } } },
    ]);
  });

  it('inserts, reorders and removes elements', () => {
    agreesWithReducer([
      { kind: 'element.insert', slideId: 's1', element: createElement('shape', { id: 'c' }) },
      { kind: 'element.reorder', slideId: 's1', from: 0, to: 2 },
      { kind: 'element.remove', slideId: 's1', elementId: 'b' },
    ]);
  });

  it('patches slides and moves them', () => {
    agreesWithReducer([
      { kind: 'slide.patch', slideId: 's1', patch: { transition: 'zoom', notes: 'hello' } },
      { kind: 'slide.move', from: 0, to: 1 },
    ]);
  });

  it('patches deck meta', () => {
    agreesWithReducer([{ kind: 'meta.patch', patch: { title: 'Renamed', transition: 'fade' } }]);
  });

  it('ignores ops that address something absent', () => {
    agreesWithReducer([
      { kind: 'element.patch', slideId: 'nope', elementId: 'a', patch: { x: 1 } },
      { kind: 'element.remove', slideId: 's1', elementId: 'nope' },
    ]);
  });
});

describe('snapshots', () => {
  it('is referentially stable between changes', () => {
    const store = createYjsDeckStore({ initial: fixture() });
    expect(store.getSnapshot()).toBe(store.getSnapshot());
    store.destroy();
  });

  it('shares structure with the previous snapshot', () => {
    const store = createYjsDeckStore({ initial: fixture() });
    const before = store.getSnapshot();

    store.apply([{ kind: 'element.patch', slideId: 's1', elementId: 'a', patch: { x: 5 } }]);
    const after = store.getSnapshot();

    expect(after).not.toBe(before);
    expect(after.slides[0]?.elements[0]).not.toBe(before.slides[0]?.elements[0]);
    // The untouched slide keeps its identity, so React can skip re-rendering it.
    expect(after.slides[1]).toBe(before.slides[1]);
    store.destroy();
  });

  it('notifies subscribers once per apply, however many ops it carries', () => {
    const store = createYjsDeckStore({ initial: fixture() });
    let notifications = 0;
    store.subscribe(() => notifications++);

    store.apply([
      { kind: 'element.patch', slideId: 's1', elementId: 'a', patch: { x: 1 } },
      { kind: 'element.patch', slideId: 's1', elementId: 'b', patch: { x: 2 } },
    ]);

    expect(notifications).toBe(1);
    store.destroy();
  });
});

describe('undo', () => {
  const drag = (store: ReturnType<typeof createYjsDeckStore>, x: number, key: string): void =>
    store.apply([{ kind: 'element.patch', slideId: 's1', elementId: 'a', patch: { x } }], {
      coalesceKey: key,
    });

  it('collapses one gesture into a single step', () => {
    const store = createYjsDeckStore({ initial: fixture() });

    for (const x of [10, 20, 30, 40]) drag(store, x, 'drag:1');
    expect(store.getSnapshot().slides[0]?.elements[0]?.x).toBe(40);

    store.undo();
    expect(store.getSnapshot().slides[0]?.elements[0]?.x).toBe(0);
    store.destroy();
  });

  it('keeps separate gestures separate', () => {
    const store = createYjsDeckStore({ initial: fixture() });

    drag(store, 10, 'drag:1');
    drag(store, 20, 'drag:2');

    store.undo();
    expect(store.getSnapshot().slides[0]?.elements[0]?.x).toBe(10);
    store.undo();
    expect(store.getSnapshot().slides[0]?.elements[0]?.x).toBe(0);
    store.destroy();
  });

  it('never merges applies that carry no coalesce key', () => {
    const store = createYjsDeckStore({ initial: fixture() });

    store.apply([{ kind: 'element.patch', slideId: 's1', elementId: 'a', patch: { x: 1 } }]);
    store.apply([{ kind: 'element.patch', slideId: 's1', elementId: 'a', patch: { x: 2 } }]);

    store.undo();
    expect(store.getSnapshot().slides[0]?.elements[0]?.x).toBe(1);
    store.destroy();
  });

  it('does not undo the seeding of an empty document', () => {
    const store = createYjsDeckStore({ initial: fixture() });
    expect(store.canUndo()).toBe(false);
    store.destroy();
  });

  it('redoes what it undid', () => {
    const store = createYjsDeckStore({ initial: fixture() });
    store.apply([{ kind: 'element.patch', slideId: 's1', elementId: 'a', patch: { x: 7 } }]);
    store.undo();
    store.redo();
    expect(store.getSnapshot().slides[0]?.elements[0]?.x).toBe(7);
    store.destroy();
  });
});

describe('text handles', () => {
  it('reads and writes element text outside the op vocabulary', () => {
    const store = createYjsDeckStore({ initial: fixture() });
    const handle = store.textHandle('s1', 'b');

    let notified = 0;
    handle.subscribe(() => notified++);
    handle.setHTML('<p>edited</p>');

    expect(handle.getHTML()).toBe('<p>edited</p>');
    expect(notified).toBe(1);
    store.destroy();
  });

  it('returns the same handle for the same element', () => {
    const store = createYjsDeckStore({ initial: fixture() });
    expect(store.textHandle('s1', 'b')).toBe(store.textHandle('s1', 'b'));
    store.destroy();
  });
});
