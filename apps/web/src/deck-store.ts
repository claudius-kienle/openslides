import type { DeckStore } from '@openslides/core';
import { createEmptyDeck, createFixtureDeck } from '@openslides/schema';
import { createYjsDeckStore } from '@openslides/store-yjs';

/**
 * The one place the application picks a `DeckStore` implementation.
 *
 * Swapping the CRDT, or pointing the editor at a collaboration server, is a
 * change to this file alone — nothing downstream knows which store it got.
 */
/**
 * Decks are addressed by name in the URL — `#/edit?deck=talk` — and stored under
 * that name locally. It is the smallest thing that makes "edit this, then
 * present this" true rather than "edit a deck, then present the fixture", and it
 * is the seam a server-backed deck library will replace.
 */
export function deckKey(name: string | null): string {
  return `openslides-${name && /^[\w-]{1,64}$/.test(name) ? name : 'fixture'}`;
}

export interface CreateStoreOptions {
  /** Persist to IndexedDB under this key. Omit for a throwaway document. */
  persistenceKey?: string;
  /** Start from a blank deck instead of the parity fixture. */
  empty?: boolean;
}

export function createFixtureStore(options: CreateStoreOptions = {}): DeckStore & {
  whenReady: Promise<void>;
} {
  return createYjsDeckStore({
    initial: options.empty ? createEmptyDeck() : createFixtureDeck(),
    persistenceKey: options.persistenceKey,
  });
}
