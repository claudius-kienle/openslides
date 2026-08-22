import type { ApplyOptions, DeckOp, DeckStore, ElementPatch, TextHandle } from '@openslides/core';
import type { Deck, Element, Style } from '@openslides/schema';
import type { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import { readDeck, SnapshotCache } from './snapshot.ts';
import {
  elementsArray,
  findElement,
  findSlide,
  metaMap,
  seedDoc,
  slidesArray,
  styleMap,
  toYElement,
  toYSlide,
  type YElement,
} from './y-shapes.ts';

/** Marks changes made by this client, so undo never reverts a collaborator's work. */
export const LOCAL_ORIGIN = Symbol('openslides.local');
/** Changes that must not appear in the undo stack (normalisation, migrations). */
export const TRANSIENT_ORIGIN = Symbol('openslides.transient');

export interface YjsDeckStoreOptions {
  /** Bring your own document — a collaboration provider will attach to it. */
  doc?: Y.Doc;
  /** Written into the document only if it is still empty once persistence loaded. */
  initial?: Deck;
  /** IndexedDB database name; omit for a purely in-memory document. */
  persistenceKey?: string;
}

export interface YjsDeckStore extends DeckStore {
  /** For collaboration providers only. Nothing above the port may touch this. */
  readonly doc: Y.Doc;
  /** Resolves once persisted state has loaded and any seeding has happened. */
  readonly whenReady: Promise<void>;
}

/**
 * `DeckStore` over Yjs.
 *
 * Everything CRDT-specific in the application lives here and in its two
 * neighbours (`y-shapes.ts`, `snapshot.ts`). Adding real collaboration means
 * attaching a provider to `doc`; replacing Yjs entirely means writing another
 * implementation of `DeckStore` and changing the one line that constructs it.
 */
export function createYjsDeckStore(options: YjsDeckStoreOptions = {}): YjsDeckStore {
  const doc = options.doc ?? new Y.Doc();
  const ownsDoc = !options.doc;

  const listeners = new Set<() => void>();
  const textHandles = new Map<string, InternalTextHandle>();
  let cache = new SnapshotCache();
  let memo: Deck | null = null;
  let lastCoalesceKey: string | undefined;

  let destroyed = false;

  const undoManager = new Y.UndoManager([metaMap(doc), slidesArray(doc)], {
    trackedOrigins: new Set([LOCAL_ORIGIN]),
    // Never merge undo items on a timer: grouping is decided explicitly by
    // `coalesceKey`, so undo behaves the same whether a drag took 50ms or 5s.
    captureTimeout: Infinity,
  });

  function onTransaction(transaction: Y.Transaction): void {
    if (transaction.changed.size === 0) return;
    for (const type of transaction.changed.keys()) cache.invalidate(type as Y.AbstractType<unknown>);
    memo = null;
    for (const handle of textHandles.values()) handle.refresh();
    for (const listener of listeners) listener();
  }
  doc.on('afterTransaction', onTransaction);

  let persistence: IndexeddbPersistence | undefined;

  async function load(): Promise<void> {
    if (options.persistenceKey) {
      const { IndexeddbPersistence } = await import('y-indexeddb');
      // The store can be destroyed while this is in flight — StrictMode does it
      // on every mount — and an orphaned provider would keep writing to a dead
      // document and holding the database open.
      if (destroyed) return;
      persistence = new IndexeddbPersistence(options.persistenceKey, doc);
      await persistence.whenSynced;
      if (destroyed) {
        persistence.destroy();
        return;
      }
    }
    if (destroyed) return;
    if (options.initial && seedDoc(doc, options.initial, TRANSIENT_ORIGIN)) {
      // Seeding is not a user action; clear anything it might have captured.
      undoManager.clear();
    }
  }

  const whenReady = load();

  // -------------------------------------------------------------------------
  // ops
  // -------------------------------------------------------------------------

  function applyOp(op: DeckOp): void {
    switch (op.kind) {
      case 'meta.patch': {
        const meta = metaMap(doc);
        for (const [key, value] of Object.entries(op.patch)) meta.set(key, value);
        return;
      }

      case 'slide.insert': {
        const slides = slidesArray(doc);
        slides.insert(clamp(op.index, slides.length), [toYSlide(op.slide)]);
        return;
      }

      case 'slide.remove': {
        const slides = slidesArray(doc);
        const index = slides.toArray().findIndex((s) => s.get('id') === op.slideId);
        if (index >= 0) slides.delete(index, 1);
        return;
      }

      case 'slide.move': {
        const slides = slidesArray(doc);
        const moved = slides.get(op.from);
        if (!moved) return;
        // Yjs has no move primitive: the node is re-created at its new index.
        // Concurrent edits to a slide being reordered are therefore lost, which
        // is an accepted trade for the prototype — users rarely fight over order.
        const clone = cloneYSlide(moved);
        slides.delete(op.from, 1);
        slides.insert(clamp(op.to, slides.length), [clone]);
        return;
      }

      case 'slide.patch': {
        const slide = findSlide(doc, op.slideId);
        if (!slide) return;
        for (const [key, value] of Object.entries(op.patch)) slide.set(key, value);
        return;
      }

      case 'element.insert': {
        const slide = findSlide(doc, op.slideId);
        if (!slide) return;
        const elements = elementsArray(slide);
        elements.insert(clamp(op.index ?? elements.length, elements.length), [toYElement(op.element)]);
        return;
      }

      case 'element.remove': {
        const slide = findSlide(doc, op.slideId);
        const found = slide && findElement(slide, op.elementId);
        if (!slide || !found) return;
        elementsArray(slide).delete(found.index, 1);
        return;
      }

      case 'element.reorder': {
        const slide = findSlide(doc, op.slideId);
        if (!slide) return;
        const elements = elementsArray(slide);
        const moved = elements.get(op.from);
        if (!moved) return;
        const clone = toYElement(moved.toJSON() as Element);
        elements.delete(op.from, 1);
        elements.insert(clamp(op.to, elements.length), [clone]);
        return;
      }

      case 'element.patch': {
        const slide = findSlide(doc, op.slideId);
        const found = slide && findElement(slide, op.elementId);
        if (!found) return;
        patchElement(found.element, op.patch);
        return;
      }
    }
  }

  /**
   * `style` merges key by key rather than being replaced: recolouring an element
   * must not clobber a collaborator's concurrent font change. This mirrors
   * `applyOpsToDeck` in `@openslides/core`, which is the reference semantics.
   */
  function patchElement(element: YElement, patch: ElementPatch): void {
    const { style, ...rest } = patch;
    for (const [key, value] of Object.entries(rest)) {
      if (value === undefined) element.delete(key);
      else element.set(key, value);
    }
    if (style) {
      const target = styleMap(element);
      for (const [key, value] of Object.entries(style as Style)) {
        if (value === undefined) target.delete(key);
        else target.set(key, value);
      }
    }
  }

  /**
   * Text bypasses the op vocabulary on purpose (see `TextHandle`), so it is
   * written straight to the document — still inside a transaction, still under
   * the local origin, so undo and collaboration treat it like any other edit.
   */
  function writeText(slideId: string, elementId: string, html: string): void {
    const slide = findSlide(doc, slideId);
    const found = slide && findElement(slide, elementId);
    if (!found) return;

    const coalesceKey = `text:${elementId}`;
    if (coalesceKey !== lastCoalesceKey) undoManager.stopCapturing();
    lastCoalesceKey = coalesceKey;

    doc.transact(() => found.element.set('html', html), LOCAL_ORIGIN);
  }

  function cloneYSlide(slide: Y.Map<unknown>): Y.Map<unknown> {
    const json = slide.toJSON() as Parameters<typeof toYSlide>[0];
    return toYSlide(json);
  }

  // -------------------------------------------------------------------------
  // port
  // -------------------------------------------------------------------------

  const store: YjsDeckStore = {
    doc,
    whenReady,

    getSnapshot() {
      memo ??= readDeck(doc, cache);
      return memo;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    apply(ops, applyOptions: ApplyOptions = {}) {
      if (ops.length === 0) return;
      if (destroyed) {
        // Silently dropping writes is how a lifecycle bug hides for an hour.
        console.warn('[openslides] ignoring ops applied to a destroyed store', ops);
        return;
      }
      const transient = applyOptions.transient === true;

      if (!transient) {
        // A new (or absent) coalesce key closes the previous undo item, so one
        // drag gesture is one undo step and two gestures are never merged.
        if (applyOptions.coalesceKey === undefined || applyOptions.coalesceKey !== lastCoalesceKey) {
          undoManager.stopCapturing();
        }
        lastCoalesceKey = applyOptions.coalesceKey;
      }

      doc.transact(() => {
        for (const op of ops) applyOp(op);
      }, transient ? TRANSIENT_ORIGIN : LOCAL_ORIGIN);
    },

    textHandle(slideId, elementId) {
      const key = `${slideId}/${elementId}`;
      const existing = textHandles.get(key);
      if (existing) return existing;

      const handle = createTextHandle(doc, slideId, elementId, writeText);
      textHandles.set(key, handle);
      return handle;
    },

    undo: () => {
      undoManager.stopCapturing();
      undoManager.undo();
    },
    redo: () => {
      undoManager.stopCapturing();
      undoManager.redo();
    },
    canUndo: () => undoManager.canUndo(),
    canRedo: () => undoManager.canRedo(),

    destroy() {
      if (destroyed) return;
      destroyed = true;
      doc.off('afterTransaction', onTransaction);
      undoManager.destroy();
      persistence?.destroy();
      listeners.clear();
      textHandles.clear();
      cache = new SnapshotCache();
      if (ownsDoc) doc.destroy();
    },
  };

  return store;
}

/**
 * Text content is not addressed by ops — see `TextHandle`. For now it is a plain
 * HTML string on the element, replaced wholesale; when the ProseMirror binding
 * lands this becomes a `Y.XmlFragment` exposed through `native`, and nothing
 * above the port changes.
 */
interface InternalTextHandle extends TextHandle {
  /** Called once per transaction by the store; fans out only on real changes. */
  refresh(): void;
}

function createTextHandle(
  doc: Y.Doc,
  slideId: string,
  elementId: string,
  writeText: (slideId: string, elementId: string, html: string) => void,
): InternalTextHandle {
  const listeners = new Set<() => void>();

  function readHtml(): string {
    const slide = findSlide(doc, slideId);
    const found = slide && findElement(slide, elementId);
    return found ? ((found.element.get('html') as string | undefined) ?? '') : '';
  }

  let last = readHtml();

  return {
    getHTML: readHtml,
    setHTML: (html) => writeText(slideId, elementId, html),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh() {
      const next = readHtml();
      if (next === last) return;
      last = next;
      for (const listener of listeners) listener();
    },
  };
}

function clamp(index: number, length: number): number {
  return Math.max(0, Math.min(index, length));
}
