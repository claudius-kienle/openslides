import { createBlankSlide, editableObjects } from '@openslides/document';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createCollaborativeDeck } from './html-store.ts';

describe('collaborative HTML store', () => {
  it('seeds a real section and snapshots Reveal markup', async () => {
    const store = createCollaborativeDeck({ title: 'HTML first' });
    await store.whenReady;
    expect(store.snapshot()).toMatchObject({ title: 'HTML first', width: 1280, height: 720 });
    expect(store.snapshot().slidesHtml).toContain('<section');
    store.destroy();
  });

  it('converges structural HTML changes', async () => {
    const a = createCollaborativeDeck();
    await a.whenReady;
    const bdoc = new Y.Doc();
    Y.applyUpdate(bdoc, Y.encodeStateAsUpdate(a.doc));
    const b = createCollaborativeDeck({ doc: bdoc });
    await b.whenReady;

    const slide = a.slides.get(0) as Y.XmlElement;
    const heading = new Y.XmlElement('h2');
    heading.setAttribute('data-os-id', 'heading');
    heading.insert(0, [new Y.XmlText('Collaborative HTML')]);
    a.transact(() => slide.insert(0, [heading]));
    Y.applyUpdate(bdoc, Y.encodeStateAsUpdate(a.doc, Y.encodeStateVector(bdoc)));

    expect(editableObjects(b.slides.get(0) as Y.XmlElement)[0]?.toString()).toContain('Collaborative HTML');
    a.destroy(); b.destroy();
  });

  it('supports native vertical sections', async () => {
    const store = createCollaborativeDeck();
    await store.whenReady;
    const stack = store.slides.get(0) as Y.XmlElement;
    store.transact(() => stack.insert(0, [createBlankSlide('vertical')]));
    expect(store.snapshot().slidesHtml).toContain('data-os-slide-id="vertical"');
    store.destroy();
  });
});
