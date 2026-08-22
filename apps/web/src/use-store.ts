import { useEffect, useState } from 'react';
import { createFixtureStore, type CreateStoreOptions } from './deck-store.ts';
import type { DeckStore } from '@openslides/core';

/**
 * Creates a store for the lifetime of a route, and waits for it to load.
 *
 * The store is created *inside* the effect rather than in a `useMemo`, because
 * StrictMode runs effects twice: a memoised store would be destroyed by the
 * first cleanup and then handed out again, dead — writes would vanish silently.
 * Creating and destroying in the same effect keeps the two in step.
 */
export function useFixtureStore(options: CreateStoreOptions = {}): {
  store: DeckStore | null;
  ready: boolean;
} {
  const { persistenceKey, empty, title, room, token, url } = options;
  const [store, setStore] = useState<DeckStore | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const created = createFixtureStore({ persistenceKey, empty, title, room, token, url });
    let alive = true;

    setStore(created);
    void created.whenReady.then(() => {
      if (alive) setReady(true);
    });

    return () => {
      alive = false;
      setReady(false);
      setStore(null);
      created.destroy();
    };
    // `token` is deliberately absent from the dependency list: it is a function
    // that mints a fresh ticket per connection, and a new identity for it on
    // every render would tear the socket down and rebuild it on every render.
  }, [persistenceKey, empty, title, room, url]);

  return { store, ready };
}
