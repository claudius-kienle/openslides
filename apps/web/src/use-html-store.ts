import type { CollaborativeDeck } from '@openslides/store-yjs';
import { useEffect, useState } from 'react';
import { createHtmlStore, type CreateHtmlStoreOptions } from './html-deck-store.ts';

export function useHtmlStore(options: CreateHtmlStoreOptions): { store: CollaborativeDeck | null; ready: boolean } {
  const { persistenceKey, title, room, token, url } = options;
  const [store, setStore] = useState<CollaborativeDeck | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const created = createHtmlStore({ persistenceKey, title, room, token, url });
    let alive = true;
    setStore(created);
    void created.whenReady.then(() => { if (alive) setReady(true); });
    return () => { alive = false; setReady(false); setStore(null); created.destroy(); };
  }, [persistenceKey, title, room, url]);
  return { store, ready };
}
