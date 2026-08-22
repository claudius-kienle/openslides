import { createDeck, createElement, createSlide } from '@openslides/schema';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { migrateTextContent } from './migrate.ts';
import { readDeck, SnapshotCache } from './snapshot.ts';
import { elementsArray, slidesArray, TEXT_CONTENT_KEY, toYSlide } from './y-shapes.ts';

/**
 * The migration from `html` strings to collaborative fragments is the only step
 * in this round that can lose someone's writing, so it is tested before it is
 * ever run against a real document.
 */

/** Builds a document the way it looked before text became collaborative. */
function legacyDoc(html = '<h1>Legacy</h1>'): Y.Doc {
  const doc = new Y.Doc();
  const deck = createDeck({
    slides: [
      createSlide({
        id: 's1',
        elements: [createElement('text', { id: 't1' }), createElement('shape', { id: 'r1' })],
      }),
    ],
  });

  doc.transact(() => {
    slidesArray(doc).insert(0, deck.slides.map(toYSlide));
    const element = elementsArray(slidesArray(doc).get(0)!).get(0)!;
    // Undo what the current writer does, leaving the old shape behind.
    element.delete(TEXT_CONTENT_KEY);
    element.set('html', html);
  });

  return doc;
}

function readHtml(doc: Y.Doc): string | undefined {
  const deck = readDeck(doc, new SnapshotCache());
  const element = deck.slides[0]?.elements[0];
  return element?.type === 'text' ? element.html : undefined;
}

describe('migrateTextContent', () => {
  it('converts a string into a fragment and keeps the text', () => {
    const doc = legacyDoc('<h1>Legacy</h1>');
    expect(migrateTextContent(doc, 'test')).toBe(1);
    expect(readHtml(doc)).toBe('<h1>Legacy</h1>');
  });

  it('removes the string, so there is only one representation left', () => {
    const doc = legacyDoc();
    migrateTextContent(doc, 'test');
    const element = elementsArray(slidesArray(doc).get(0)!).get(0)!;

    expect(element.get('html')).toBeUndefined();
    expect(element.get(TEXT_CONTENT_KEY)).toBeInstanceOf(Y.XmlFragment);
  });

  it('does nothing the second time', () => {
    const doc = legacyDoc();
    expect(migrateTextContent(doc, 'test')).toBe(1);
    expect(migrateTextContent(doc, 'test')).toBe(0);
  });

  it('leaves other element types alone', () => {
    const doc = legacyDoc();
    migrateTextContent(doc, 'test');
    const shape = elementsArray(slidesArray(doc).get(0)!).get(1)!;
    expect(shape.get(TEXT_CONTENT_KEY)).toBeUndefined();
  });

  it('never enters the undo stack', () => {
    const doc = legacyDoc();
    const undoManager = new Y.UndoManager([slidesArray(doc)], {
      trackedOrigins: new Set(['user']),
    });

    migrateTextContent(doc, 'migration');
    expect(undoManager.canUndo()).toBe(false);
  });

  it('converges when two clients migrate the same document at once', () => {
    const a = legacyDoc('<p>Race</p>');
    const b = new Y.Doc();
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));

    // Both migrate before hearing from the other, then exchange updates.
    migrateTextContent(a, 'test');
    migrateTextContent(b, 'test');
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));

    expect(readHtml(a)).toBe(readHtml(b));
    expect(readHtml(a)).toBe('<p>Race</p>');
  });
});
