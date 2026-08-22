import type { PresentationHandle } from '@openslides/core';
import { revealEngine } from '@openslides/present';
import { useEffect, useRef } from 'react';
import { deckKey } from '../deck-store.ts';
import { useHashParams } from '../hash.ts';
import { useFixtureStore } from '../use-store.ts';

/**
 * reveal.js, mounted through the `PresentationEngine` port — on the same stored
 * deck the editor writes, so presenting shows what you just authored.
 */
export function PresentRoute() {
  const params = useHashParams();
  const { store, ready } = useFixtureStore({
    persistenceKey: params.has('fresh') ? undefined : deckKey(params.get('deck')),
  });
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!ready || !store || !container) return;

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
  }, [ready, store]);

  return <div ref={containerRef} className="h-full w-full" />;
}
