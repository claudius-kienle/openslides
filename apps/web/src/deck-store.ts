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
 * The IndexedDB key for a deck.
 *
 * Every deck belongs to an account and lives on the server, and every one of
 * them still keeps a local copy — which is what lets one open, and be edited,
 * while the network is away.
 */
export function serverDeckKey(id: string): string {
  return `openslides-deck-${id}`;
}

export interface CreateStoreOptions {
  /** Persist to IndexedDB under this key. Omit for a throwaway document. */
  persistenceKey?: string;
  /** Start from a blank deck instead of the parity fixture. */
  empty?: boolean;
  /**
   * Title for the document if this client is the one that seeds it. The deck
   * row on the server is created before anybody opens the deck, so without this
   * a deck named in the library would open as "Untitled deck" and the two names
   * would disagree until somebody typed one.
   */
  title?: string;
  /** Room to collaborate in. Omitted by the parity view, which has no server. */
  room?: string | null;
  /**
   * What to present to the server. A function is re-invoked on every
   * reconnection, which is how an owned deck's short-lived ticket outlives the
   * connection it was minted for.
   */
  token?: string | (() => Promise<string>);
  /** Explicit server URL, for a deck that is only reachable through one. */
  url?: string;
}

/**
 * Where the collaboration server is, if there is one.
 *
 * Build-time configuration with a development default, so `pnpm dev` plus a
 * running `apps/collab` is all it takes — and a build with the variable unset
 * produces an application that never opens a socket.
 */
const COLLAB_URL = import.meta.env.VITE_COLLAB_URL;

export function createFixtureStore(options: CreateStoreOptions = {}): DeckStore & {
  whenReady: Promise<void>;
} {
  const url = options.url ?? COLLAB_URL ?? (import.meta.env.DEV ? 'ws://127.0.0.1:1234' : undefined);

  const initial = options.empty ? createEmptyDeck() : createFixtureDeck();

  return createYjsDeckStore({
    initial: options.title ? { ...initial, meta: { ...initial.meta, title: options.title } } : initial,
    persistenceKey: options.persistenceKey,
    // Seeding happens locally either way: `whenReady` waits for IndexedDB, not
    // for the socket, so the editor opens with the server down and catches up
    // when it returns.
    collab: options.room && url ? { url, room: options.room, token: options.token } : undefined,
  });
}
