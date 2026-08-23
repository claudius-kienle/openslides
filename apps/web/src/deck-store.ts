import type { DeckStore } from '@openslides/core';
import { createEmptyDeck, createFixtureDeck, type Deck } from '@openslides/schema';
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
   * A document to seed from, when one has been prepared elsewhere — an import,
   * for instance. It wins over `empty`, and, like every other seed, it only
   * takes effect on a document that is still empty.
   */
  initial?: Deck;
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
 * Where the collaboration server is.
 *
 * The same origin the page came from, because anything else is a second address
 * to configure and get wrong: a hard-coded `127.0.0.1` is correct on the machine
 * running the server and, on any other machine, is that machine's own localhost
 * — which fails, silently, leaving a second person editing a private copy of a
 * deck they believe they are sharing. `/collab` is proxied to the server in
 * development exactly as `/api` already is, and served by it in production.
 *
 * `VITE_COLLAB_URL` still wins, for the deployment that puts the socket
 * somewhere else.
 *
 * Pure, and takes its inputs, so `deck-store.test.ts` can ask it what it does
 * behind TLS or on a laptop's address without a browser.
 */
export function collabUrl(
  location: Pick<Location, 'protocol' | 'host'>,
  configured?: string,
): string {
  if (configured) return configured;
  return `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/collab`;
}

export function createFixtureStore(options: CreateStoreOptions = {}): DeckStore & {
  whenReady: Promise<void>;
} {
  const url = options.url ?? collabUrl(window.location, import.meta.env.VITE_COLLAB_URL);

  const initial = options.initial ?? (options.empty ? createEmptyDeck() : createFixtureDeck());

  return createYjsDeckStore({
    initial: options.title ? { ...initial, meta: { ...initial.meta, title: options.title } } : initial,
    persistenceKey: options.persistenceKey,
    // Seeding happens locally either way: `whenReady` waits for IndexedDB, not
    // for the socket, so the editor opens with the server down and catches up
    // when it returns.
    collab: options.room ? { url, room: options.room, token: options.token } : undefined,
  });
}
