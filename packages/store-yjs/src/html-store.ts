import type { ConnectionStatus, PresencePort } from '@openslides/core';
import {
  metaMap,
  seedHtmlDocument,
  slidesFragment,
  snapshotDocument,
  themeText,
  type HtmlDeckSnapshot,
} from '@openslides/document';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import type { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import { createAwarenessPresence } from './presence.ts';
import { connectProvider, type CollabOptions } from './provider.ts';

export const HTML_LOCAL_ORIGIN = Symbol('openslides.html.local');
export const HTML_TRANSIENT_ORIGIN = Symbol('openslides.html.transient');

export interface CollaborativeDeck {
  readonly doc: Y.Doc;
  readonly slides: Y.XmlFragment;
  readonly meta: Y.Map<unknown>;
  readonly themeCss: Y.Text;
  readonly whenReady: Promise<void>;
  readonly presence: PresencePort | null;
  snapshot(): HtmlDeckSnapshot;
  subscribe(listener: () => void): () => void;
  transact<T>(change: () => T, options?: { coalesceKey?: string; transient?: boolean }): T;
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  destroy(): void;
}

export interface CollaborativeDeckOptions {
  doc?: Y.Doc;
  title?: string;
  persistenceKey?: string;
  collab?: CollabOptions;
}

export function createCollaborativeDeck(options: CollaborativeDeckOptions = {}): CollaborativeDeck {
  const doc = options.doc ?? new Y.Doc();
  const ownsDoc = !options.doc;
  const slides = slidesFragment(doc);
  const meta = metaMap(doc);
  const themeCss = themeText(doc);
  const listeners = new Set<() => void>();
  let memo: HtmlDeckSnapshot | undefined;
  let destroyed = false;
  let lastCoalesceKey: string | undefined;

  const undoManager = new Y.UndoManager([slides, meta, themeCss], {
    trackedOrigins: new Set([HTML_LOCAL_ORIGIN]),
    captureTimeout: Infinity,
  });

  const notify = (transaction: Y.Transaction): void => {
    if (transaction.changed.size === 0) return;
    memo = undefined;
    for (const listener of listeners) listener();
  };
  doc.on('afterTransaction', notify);

  let persistence: IndexeddbPersistence | undefined;
  let provider: HocuspocusProvider | undefined;
  let presence: (PresencePort & { destroy(): void }) | null = null;
  let connection: ConnectionStatus = options.collab ? 'connecting' : 'offline';
  const statusListeners = new Set<() => void>();

  if (options.collab) {
    provider = connectProvider(doc, options.collab);
    provider.on('status', ({ status }: { status: string }) => {
      connection = status === 'connected' ? 'connected' : 'connecting';
      for (const listener of statusListeners) listener();
    });
    provider.on('disconnect', () => {
      connection = 'offline';
      for (const listener of statusListeners) listener();
    });
    presence = createAwarenessPresence({
      awareness: provider.awareness!,
      status: () => connection,
      onStatusChange(listener) {
        statusListeners.add(listener);
        return () => statusListeners.delete(listener);
      },
    });
  }

  async function load(): Promise<void> {
    if (options.persistenceKey) {
      const { IndexeddbPersistence } = await import('y-indexeddb');
      if (destroyed) return;
      persistence = new IndexeddbPersistence(options.persistenceKey, doc);
      await persistence.whenSynced;
      if (destroyed) {
        persistence.destroy();
        return;
      }
    }
    if (provider && slides.length === 0) {
      await Promise.race([
        new Promise<void>((resolve) => provider?.on('synced', () => resolve())),
        new Promise<void>((resolve) => setTimeout(resolve, 3_000)),
      ]);
    }
    if (!destroyed && seedHtmlDocument(doc, options.title)) undoManager.clear();
  }

  const whenReady = load();
  return {
    doc,
    slides,
    meta,
    themeCss,
    whenReady,
    presence,
    snapshot() {
      memo ??= snapshotDocument(doc);
      return memo;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    transact(change, transactionOptions = {}) {
      if (destroyed) throw new Error('cannot edit a destroyed deck');
      if (!transactionOptions.transient && transactionOptions.coalesceKey !== lastCoalesceKey) {
        undoManager.stopCapturing();
      }
      lastCoalesceKey = transactionOptions.coalesceKey;
      let result!: ReturnType<typeof change>;
      doc.transact(() => { result = change(); }, transactionOptions.transient ? HTML_TRANSIENT_ORIGIN : HTML_LOCAL_ORIGIN);
      return result;
    },
    undo() { undoManager.stopCapturing(); undoManager.undo(); },
    redo() { undoManager.stopCapturing(); undoManager.redo(); },
    canUndo: () => undoManager.canUndo(),
    canRedo: () => undoManager.canRedo(),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      doc.off('afterTransaction', notify);
      undoManager.destroy();
      presence?.destroy();
      provider?.destroy();
      persistence?.destroy();
      listeners.clear();
      statusListeners.clear();
      if (ownsDoc) doc.destroy();
    },
  };
}
