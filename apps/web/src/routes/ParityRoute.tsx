import type { PresentationHandle } from '@openslides/core';
import type { HtmlDeckSnapshot } from '@openslides/document';
import { HtmlDeckEditor } from '@openslides/editor';
import { htmlRevealEngine } from '@openslides/present';
import { useEffect, useRef } from 'react';
import { useHtmlStore } from '../use-html-store.ts';

/** Development instrument: the HTML editor and Reveal consume one document. */
export function ParityRoute() {
  const { store, ready } = useHtmlStore({ title: 'HTML parity' });
  const revealRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ready || !store || !revealRef.current) return;
    let handle: PresentationHandle<HtmlDeckSnapshot> | undefined;
    let cancelled = false;
    void htmlRevealEngine.mount(revealRef.current, store.snapshot(), {
      embedded: true, controls: false, keyboard: false, transitionsDisabled: true,
    }).then((mounted) => { if (cancelled) mounted.destroy(); else handle = mounted; });
    const unsubscribe = store.subscribe(() => handle?.sync(store.snapshot()));
    return () => { cancelled = true; unsubscribe(); handle?.destroy(); };
  }, [ready, store]);
  if (!ready || !store) return null;
  return <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', height: '100%' }}>
    <HtmlDeckEditor store={store} />
    <div ref={revealRef} />
  </div>;
}
