import type { PresentationHandle } from '@openslides/core';
import { revealEngine } from '@openslides/present';
import { useEffect, useMemo, useRef } from 'react';
import { api } from '../api.ts';
import { serverDeckKey } from '../deck-store.ts';
import { useHashParams } from '../hash.ts';
import { useRequiredSession } from '../session.ts';
import { useFixtureStore } from '../use-store.ts';

/**
 * reveal.js, mounted through the `PresentationEngine` port — on the same stored
 * deck the editor writes, so presenting shows what you just authored.
 *
 * It opens the same socket the editor does, which is what lets a presentation
 * follow edits made by whoever is still working on the deck while you are
 * talking over it.
 */
export function PresentRoute() {
  const params = useHashParams();
  const id = params.get('id');
  const { user, pending } = useRequiredSession();

  useEffect(() => {
    if (!pending && user && !id) window.location.hash = '#/decks';
  }, [pending, user, id]);

  const token = useMemo(
    () => (id ? () => api.ticket(id).then((issued) => issued.token) : undefined),
    [id],
  );

  const { store, ready } = useFixtureStore(
    id && user
      ? { persistenceKey: serverDeckKey(id), empty: true, room: `deck:${id}`, token }
      : {},
  );
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!id || !ready || !store || !container) return;

    let handle: PresentationHandle | undefined;
    let cancelled = false;

    revealEngine.mount(container, store.getSnapshot(), { controls: true }).then((mounted) => {
      if (cancelled) {
        mounted.destroy();
        return;
      }
      handle = mounted;
    });

    // The presentation follows the document, so an edit in another tab shows up
    // here without a reload.
    const unsubscribe = store.subscribe(() => handle?.sync(store.getSnapshot()));

    return () => {
      cancelled = true;
      unsubscribe();
      handle?.destroy();
    };
  }, [id, ready, store]);

  return <div ref={containerRef} className="h-full w-full" />;
}
