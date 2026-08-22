import type { DeckStore } from '@openslides/core';
import { createFixtureDeck } from '@openslides/schema';
import { createYjsDeckStore } from '@openslides/store-yjs';

/**
 * The one place the application picks a `DeckStore` implementation.
 *
 * Swapping the CRDT, or pointing the editor at a collaboration server, is a
 * change to this file alone — nothing downstream knows which store it got.
 */
export interface CreateStoreOptions {
  /** Persist to IndexedDB under this key. Omit for a throwaway document. */
  persistenceKey?: string;
}

export function createFixtureStore(options: CreateStoreOptions = {}): DeckStore & {
  whenReady: Promise<void>;
} {
  return createYjsDeckStore({
    initial: createFixtureDeck(),
    persistenceKey: options.persistenceKey,
  });
}
