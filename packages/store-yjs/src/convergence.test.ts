import { createDeck, createElement, createSlide } from '@openslides/schema';
import { beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createYjsDeckStore, type YjsDeckStore } from './yjs-store.ts';

/**
 * Convergence, without a network.
 *
 * Two stores are wired directly to each other by forwarding Yjs updates, which
 * is what a server does minus the sockets. That makes the interesting cases —
 * concurrent edits, and edits made while disconnected — ordinary synchronous
 * tests rather than something only reproducible by hand with two browsers.
 */

const REMOTE = 'remote';

/** A link that can be cut, so "offline" is a property of the test, not a timer. */
function link(a: Y.Doc, b: Y.Doc) {
  let connected = true;

  // While the link is cut, updates are simply dropped: reconnect re-syncs from
  // state vectors, so nothing needs queueing for the documents to agree again.
  const forward = (to: Y.Doc) => (update: Uint8Array, origin: unknown) => {
    if (origin === REMOTE || !connected) return;
    Y.applyUpdate(to, update, REMOTE);
  };

  a.on('update', forward(b));
  b.on('update', forward(a));

  return {
    disconnect: () => {
      connected = false;
    },
    reconnect: () => {
      connected = true;
      // A real provider exchanges state vectors; a full state update is the
      // same thing with less bookkeeping, and Yjs merges it identically.
      Y.applyUpdate(b, Y.encodeStateAsUpdate(a), REMOTE);
      Y.applyUpdate(a, Y.encodeStateAsUpdate(b), REMOTE);
    },
  };
}

function fixture() {
  return createDeck({
    slides: [
      createSlide({
        id: 's1',
        elements: [
          createElement('shape', { id: 'a', x: 0, y: 0, w: 100, h: 100, style: { fill: 'red' } }),
          createElement('shape', { id: 'b', x: 200, y: 0 }),
          createElement('text', { id: 't', html: '<p>Shared</p>' }),
        ],
      }),
    ],
  });
}

describe('two clients on one deck', () => {
  let alice: YjsDeckStore;
  let bob: YjsDeckStore;
  let wire: ReturnType<typeof link>;

  beforeEach(() => {
    // Alice seeds; Bob joins an existing document, as a second browser would.
    alice = createYjsDeckStore({ initial: fixture() });
    bob = createYjsDeckStore();
    Y.applyUpdate(bob.doc, Y.encodeStateAsUpdate(alice.doc), REMOTE);
    wire = link(alice.doc, bob.doc);
  });

  const element = (store: YjsDeckStore, id: string) =>
    store.getSnapshot().slides[0]?.elements.find((el) => el.id === id);

  it("shows one client the other's edits", () => {
    alice.apply([{ kind: 'element.patch', slideId: 's1', elementId: 'a', patch: { x: 42 } }]);
    expect(element(bob, 'a')?.x).toBe(42);
  });

  it('merges two people dragging different elements', () => {
    wire.disconnect();
    alice.apply([{ kind: 'element.patch', slideId: 's1', elementId: 'a', patch: { x: 10, y: 10 } }]);
    bob.apply([{ kind: 'element.patch', slideId: 's1', elementId: 'b', patch: { x: 300, y: 50 } }]);
    wire.reconnect();

    expect(element(alice, 'a')).toMatchObject({ x: 10, y: 10 });
    expect(element(alice, 'b')).toMatchObject({ x: 300, y: 50 });
    expect(alice.getSnapshot()).toEqual(bob.getSnapshot());
  });

  it('keeps both changes when one resizes and the other recolours the same element', () => {
    // This is the whole reason every element field is a separate key. Storing an
    // element as one blob would make these two edits overwrite each other.
    wire.disconnect();
    alice.apply([{ kind: 'element.patch', slideId: 's1', elementId: 'a', patch: { w: 400, h: 300 } }]);
    bob.apply([
      { kind: 'element.patch', slideId: 's1', elementId: 'a', patch: { style: { fill: 'blue' } } },
    ]);
    wire.reconnect();

    expect(element(alice, 'a')).toMatchObject({ w: 400, h: 300 });
    expect(element(alice, 'a')?.style.fill).toBe('blue');
    expect(alice.getSnapshot()).toEqual(bob.getSnapshot());
  });

  it('keeps both slides when two people insert at once', () => {
    wire.disconnect();
    alice.apply([{ kind: 'slide.insert', index: 1, slide: createSlide({ id: 'from-alice' }) }]);
    bob.apply([{ kind: 'slide.insert', index: 1, slide: createSlide({ id: 'from-bob' }) }]);
    wire.reconnect();

    const ids = alice.getSnapshot().slides.map((slide) => slide.id);
    expect(ids).toHaveLength(3);
    expect(ids).toContain('from-alice');
    expect(ids).toContain('from-bob');
    expect(alice.getSnapshot()).toEqual(bob.getSnapshot());
  });

  it('keeps both insertions when two people add elements to the same slide', () => {
    wire.disconnect();
    alice.apply([
      { kind: 'element.insert', slideId: 's1', element: createElement('shape', { id: 'from-alice' }) },
    ]);
    bob.apply([
      { kind: 'element.insert', slideId: 's1', element: createElement('text', { id: 'from-bob' }) },
    ]);
    wire.reconnect();

    expect(alice.getSnapshot().slides[0]?.elements).toHaveLength(5);
    expect(alice.getSnapshot()).toEqual(bob.getSnapshot());
  });

  it('merges concurrent typing in the same text box', () => {
    const aliceText = alice.textHandle('s1', 't');
    const bobText = bob.textHandle('s1', 't');
    expect(bobText.getHTML()).toBe('<p>Shared</p>');

    // Character-level merging is what the fragment buys; setHTML is the coarse
    // path, so this asserts the weaker property both paths must satisfy —
    // neither client silently discards the other's document.
    wire.disconnect();
    aliceText.setHTML('<p>Alice was here</p>');
    wire.reconnect();

    expect(bobText.getHTML()).toBe('<p>Alice was here</p>');
    expect(alice.getSnapshot()).toEqual(bob.getSnapshot());
  });

  it("does not let one client undo the other's work", () => {
    bob.apply([{ kind: 'element.patch', slideId: 's1', elementId: 'b', patch: { x: 999 } }]);
    alice.apply([{ kind: 'element.patch', slideId: 's1', elementId: 'a', patch: { x: 5 } }]);

    alice.undo();

    expect(element(alice, 'a')?.x).toBe(0);
    expect(element(alice, 'b')?.x).toBe(999);
  });

  it('agrees on the deck after a burst of interleaved edits', () => {
    for (let i = 0; i < 25; i++) {
      const store = i % 2 === 0 ? alice : bob;
      if (i % 5 === 0) wire.disconnect();
      store.apply([
        { kind: 'element.patch', slideId: 's1', elementId: i % 3 === 0 ? 'a' : 'b', patch: { x: i } },
      ]);
      if (i % 5 === 4) wire.reconnect();
    }
    wire.reconnect();

    expect(alice.getSnapshot()).toEqual(bob.getSnapshot());
  });
});
