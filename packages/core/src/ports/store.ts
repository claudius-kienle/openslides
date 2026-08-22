import type { Deck } from '@openslides/schema';
import type { DeckOp } from '../ops.ts';
import type { PresencePort } from './presence.ts';

/**
 * The document-state port.
 *
 * This is the single seam between the application and whatever holds the
 * document. Today that is Yjs (`@openslides/store-yjs`); swapping in Loro,
 * Automerge, or a plain local store means writing one more implementation of
 * this interface and changing one line where the store is constructed.
 *
 * The rules that make that possible:
 *   - reads are plain JSON snapshots, never live CRDT objects;
 *   - writes are `DeckOp[]`, never direct mutation;
 *   - nothing CRDT-shaped ever crosses this boundary — except through the
 *     deliberately opaque `TextHandle.native`, which only a matching rich-text
 *     binding is allowed to unwrap.
 */
export interface DeckStore {
  /**
   * The current document. Must be referentially stable between changes, and
   * must share structure across changes: React bails out of re-rendering a
   * slide or element whose object identity did not change.
   */
  getSnapshot(): Deck;

  /** Subscribe to document changes. Shaped for `useSyncExternalStore`. */
  subscribe(listener: () => void): () => void;

  /**
   * Apply ops atomically: one call is one undo step, and one change
   * notification, however many ops it contains.
   */
  apply(ops: readonly DeckOp[], options?: ApplyOptions): void;

  /** Rich text lives outside the op vocabulary — see `TextHandle`. */
  textHandle(slideId: string, elementId: string): TextHandle;

  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;

  /**
   * Who else is editing, when the store is connected to anything. Null for a
   * single-player store, which is a perfectly valid store.
   */
  readonly presence?: PresencePort | null;

  /** Release subscriptions, persistence and network resources. */
  destroy(): void;
}

export interface ApplyOptions {
  /**
   * Groups consecutive applies into a single undo step. A drag emits one
   * `element.patch` per animation frame with the same key, and undo reverts the
   * whole gesture rather than one frame of it.
   */
  coalesceKey?: string;
  /**
   * Marks a change as not undoable — used for programmatic normalisation, never
   * for user intent.
   */
  transient?: boolean;
}

/**
 * A handle to one text element's content.
 *
 * Character-level merging cannot survive coarse patching, so text is the one
 * part of the document that is not addressed by ops. The handle keeps the
 * concrete representation opaque: a store may back it with a string, or with a
 * `Y.XmlFragment` exposed through `native` for a collaborative ProseMirror
 * binding. The editor only needs `getHTML`/`setHTML` until that binding exists.
 */
export interface TextHandle {
  getHTML(): string;
  setHTML(html: string): void;
  subscribe(listener: () => void): () => void;
  /**
   * The store's native text object, for bindings that need it (y-prosemirror).
   * Anything reading this is, by definition, store-specific and must be paired
   * with a matching store implementation.
   */
  readonly native?: unknown;
}
