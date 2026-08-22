import type { ApplyOptions, DeckOp, DeckStore, ElementPatch, TextHandle } from '@openslides/core';
import { fragmentToHTML, htmlToFragment } from '@openslides/richtext';
import type { Deck, Style } from '@openslides/schema';
import type { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import type { ConnectionStatus, PresencePort } from '@openslides/core';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import { migrateTextContent } from './migrate.ts';
import { createAwarenessPresence } from './presence.ts';
import { connectProvider, type CollabOptions } from './provider.ts';
import { readDeck, SnapshotCache } from './snapshot.ts';
import {
  cloneYElement,
  cloneYSlide,
  elementsArray,
  findElement,
  findSlide,
  metaMap,
  newTextFragment,
  seedDoc,
  slidesArray,
  styleMap,
  textFragment,
  toYElement,
  toYSlide,
  type YElement,
} from './y-shapes.ts';

/**
 * What `TextHandle.native` carries for this store.
 *
 * The port declares `native` opaque and store-specific; this is that type, made
 * explicit so the ProseMirror binding can declare the coupling instead of
 * guessing at it. The undo manager travels with the fragment on purpose —
 * y-prosemirror will create its own if it is not handed one, and then undo works
 * inside a text box but not outside it.
 */
export interface YjsTextBinding {
  fragment: Y.XmlFragment;
  undoManager: Y.UndoManager;
  /**
   * Closes the current undo item.
   *
   * The undo manager never groups on a timer (see `captureTimeout` below), so
   * without this a typing session would merge into whatever preceded it and undo
   * would swallow the drag before it. The binding calls this when a text session
   * starts and after each pause in typing, which is the granularity y-prosemirror
   * would give with its own manager — and this is still one stack, not two.
   */
  boundary(): void;
}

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
  /** Connect to a collaboration server. Omit to stay single-player. */
  collab?: CollabOptions;
}

export interface YjsDeckStore extends DeckStore {
  /** For collaboration providers only. Nothing above the port may touch this. */
  readonly doc: Y.Doc;
  /**
   * Resolves once *local* state has loaded and any seeding and migration has
   * happened — deliberately not once the network has. A collaboration server
   * being down must not turn into a blank editor.
   */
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

  /**
   * Undo covers the whole document, and the scope is the document itself rather
   * than the two roots inside it. That is not a shortcut: a `Y.UndoManager` only
   * tracks a transaction whose *directly changed* types are in scope, and typing
   * changes a text element's fragment — never the slides array containing it. A
   * root-level scope would therefore ignore every keystroke, which is the same
   * "undo works inside a text box but not outside it" bug arrived at from the
   * other direction.
   */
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
  let provider: HocuspocusProvider | undefined;
  let presence: (PresencePort & { destroy(): void }) | null = null;
  let connection: ConnectionStatus = options.collab ? 'connecting' : 'offline';
  const statusListeners = new Set<() => void>();

  if (options.collab) {
    provider = connectProvider(doc, options.collab);
    provider.on('status', (event: { status: string }) => {
      connection = event.status === 'connected' ? 'connected' : 'connecting';
      for (const listener of statusListeners) listener();
    });
    provider.on('disconnect', () => {
      connection = 'offline';
      for (const listener of statusListeners) listener();
    });

    presence = createAwarenessPresence({
      awareness: provider.awareness!,
      status: () => connection,
      onStatusChange: (listener) => {
        statusListeners.add(listener);
        return () => statusListeners.delete(listener);
      },
    });
  }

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

    // An empty *collaborative* document may not be empty at all — it may be one
    // the server has not sent yet, and seeding it anyway would give everyone two
    // copies of the deck. So seeding, and only seeding, waits to hear from the
    // server. `whenReady` does not: it resolves here, the editor opens, and the
    // deck appears when the answer arrives or the wait times out.
    if (provider && slidesArray(doc).length === 0) void seedWhenServerHasSpoken();
    else seedAndMigrate();
  }

  /** Long enough for a reachable server to answer; short enough not to feel broken. */
  const SEED_GRACE_MS = 3_000;

  async function seedWhenServerHasSpoken(): Promise<void> {
    await Promise.race([
      new Promise<void>((resolve) => provider?.on('synced', () => resolve())),
      new Promise<void>((resolve) => setTimeout(resolve, SEED_GRACE_MS)),
    ]);
    if (destroyed) return;
    seedAndMigrate();
  }

  function seedAndMigrate(): void {
    if (options.initial && seedDoc(doc, options.initial, TRANSIENT_ORIGIN)) {
      // Seeding is not a user action; clear anything it might have captured.
      undoManager.clear();
    }

    // Documents written before text became collaborative carry `html` strings.
    migrateTextContent(doc, TRANSIENT_ORIGIN);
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
        const clone = cloneYElement(moved);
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
   * Ends whatever undo item is open, and claims the coalesce key for this text
   * box so a later op elsewhere cannot merge into the typing that just happened.
   */
  function textBoundary(elementId: string, coalesceKey = `text:${elementId}`): void {
    if (coalesceKey !== lastCoalesceKey) undoManager.stopCapturing();
    lastCoalesceKey = coalesceKey;
  }

  /**
   * Text bypasses the op vocabulary on purpose (see `TextHandle`), so it is
   * written straight to the document — still inside a transaction, still under
   * the local origin, so undo and collaboration treat it like any other edit.
   *
   * This replaces the whole fragment, which is the coarse path: setting text
   * programmatically. Typing goes through the ProseMirror binding instead, and
   * merges per character.
   */
  function writeText(slideId: string, elementId: string, html: string): void {
    const slide = findSlide(doc, slideId);
    const found = slide && findElement(slide, elementId);
    if (!found) return;

    textBoundary(elementId, `text:${elementId}`);

    doc.transact(() => {
      const existing = textFragment(found.element);
      if (!existing) {
        found.element.set('content', newTextFragment(html));
        return;
      }
      existing.delete(0, existing.length);
      htmlToFragment(html, existing);
    }, LOCAL_ORIGIN);
  }

  // -------------------------------------------------------------------------
  // port
  // -------------------------------------------------------------------------

  const store: YjsDeckStore = {
    doc,
    whenReady,
    presence,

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

      const handle = createTextHandle(doc, slideId, elementId, writeText, undoManager, () =>
        textBoundary(elementId),
      );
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
      presence?.destroy();
      provider?.destroy();
      persistence?.destroy();
      statusListeners.clear();
      listeners.clear();
      textHandles.clear();
      cache = new SnapshotCache();
      if (ownsDoc) doc.destroy();
    },
  };

  return store;
}

/**
 * Text content is not addressed by ops — see `TextHandle`. It lives in a
 * `Y.XmlFragment` on the element, exposed through `native` for the ProseMirror
 * binding and rendered to HTML on read for everyone else.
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
  undoManager: Y.UndoManager,
  boundary: () => void,
): InternalTextHandle {
  const listeners = new Set<() => void>();

  function fragmentOf(): Y.XmlFragment | undefined {
    const slide = findSlide(doc, slideId);
    const found = slide && findElement(slide, elementId);
    return found ? textFragment(found.element) : undefined;
  }

  function readHtml(): string {
    const fragment = fragmentOf();
    return fragment ? fragmentToHTML(fragment) : '';
  }

  let last = readHtml();

  /**
   * The binding is cached, and its identity matters: consumers use it as an
   * effect dependency, so handing out a fresh object on every read would tear
   * down and rebuild the ProseMirror binding on every keystroke. It is rebuilt
   * only when the underlying fragment is actually a different one.
   */
  let binding: YjsTextBinding | undefined;

  return {
    getHTML: readHtml,
    setHTML: (html) => writeText(slideId, elementId, html),
    get native(): YjsTextBinding | undefined {
      const fragment = fragmentOf();
      if (!fragment) return undefined;
      if (binding?.fragment !== fragment) binding = { fragment, undoManager, boundary };
      return binding;
    },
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
