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
 * The IndexedDB key for a deck that lives on the server.
 *
 * Owned decks keep a local copy like every other document, which is what lets
 * one open while the network is down. The id namespace is kept separate from
 * the local `?deck=<name>` one so a local deck called `talk` and a server deck
 * can never collide.
 */
export function serverDeckKey(id: string): string {
  return `openslides-deck-${id}`;
}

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
  /** Room to collaborate in. Omit to stay single-player. */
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
const COLLAB_TOKEN = import.meta.env.VITE_COLLAB_TOKEN;

/**
 * Whether this session should collaborate, and in which room.
 *
 * `#/edit?collab` opts in and uses the deck's own key as the room, which is what
 * makes two windows on the same URL land in the same document. Passing a value —
 * `?collab=demo` — names the room explicitly, which is how the browser tests
 * isolate themselves from each other.
 */
export function collabRoom(params: URLSearchParams, key: string): string | null {
  if (!params.has('collab')) return null;
  const named = params.get('collab');
  return named && /^[\w-]{1,64}$/.test(named) ? named : key;
}

export function createFixtureStore(options: CreateStoreOptions = {}): DeckStore & {
  whenReady: Promise<void>;
} {
  const url = options.url ?? COLLAB_URL ?? (import.meta.env.DEV ? 'ws://127.0.0.1:1234' : undefined);

  return createYjsDeckStore({
    initial: options.empty ? createEmptyDeck() : createFixtureDeck(),
    persistenceKey: options.persistenceKey,
    // Seeding happens locally either way: `whenReady` waits for IndexedDB, not
    // for the socket, so the editor opens with the server down and catches up
    // when it returns.
    collab:
      options.room && url
        ? { url, room: options.room, token: options.token ?? COLLAB_TOKEN }
        : undefined,
  });
}
