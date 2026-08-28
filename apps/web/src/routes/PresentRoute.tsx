import type { PresentationHandle } from '@openslides/core';
import type { HtmlDeckSnapshot } from '@openslides/document';
import { htmlRevealEngine } from '@openslides/present';
import { useEffect, useMemo, useRef } from 'react';
import { api } from '../api.ts';
import { serverDeckKey } from '../html-deck-store.ts';
import { useHashParams } from '../hash.ts';
import { useRequiredSession } from '../session.ts';
import { useHtmlStore } from '../use-html-store.ts';

/**
 * reveal.js, mounted through the `PresentationEngine` port — on the same stored
 * deck the editor writes, so presenting shows what you just authored.
 *
 * It opens the same socket the editor does, which is what lets a presentation
 * follow edits made by whoever is still working on the deck while you are
 * talking over it.
 */
/**
 * How long a burst of edits is allowed to accumulate before the presentation
 * re-reads the document. Every keystroke of a co-author is a change; rebuilding
 * the slide list for each one is what makes a projected deck flicker while
 * somebody else is still working on it.
 */
const SYNC_QUIET_MS = 200;

export function PresentRoute() {
  const params = useHashParams();
  const id = params.get('id');
  // `#/present?id=…&slide=3` — presenting starts where the presenter was.
  const slideIndex = Number.parseInt(params.get('slide') ?? '', 10);
  const { user, pending } = useRequiredSession();

  useEffect(() => {
    if (!pending && user && !id) window.location.hash = '#/decks';
  }, [pending, user, id]);

  const token = useMemo(
    () => (id ? () => api.ticket(id).then((issued) => issued.token) : undefined),
    [id],
  );

  const { store, ready } = useHtmlStore(
    id && user
      ? { persistenceKey: serverDeckKey(id), room: `deck:${id}`, token }
      : {},
  );
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!id || !ready || !store || !container) return;

    let handle: PresentationHandle<HtmlDeckSnapshot> | undefined;
    let cancelled = false;

    htmlRevealEngine
      .mount(container, store.snapshot(), {
        controls: true,
        ...(Number.isFinite(slideIndex) && slideIndex > 0 ? { slideIndex } : {}),
      })
      .then((mounted) => {
        if (cancelled) {
          mounted.destroy();
          return;
        }
        handle = mounted;
      });

    // The presentation follows the document, so an edit in another tab shows up
    // here without a reload — coalesced, because a person typing produces one
    // change per character and the audience is watching.
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = store.subscribe(() => {
      clearTimeout(quiet);
      quiet = setTimeout(() => handle?.sync(store.snapshot()), SYNC_QUIET_MS);
    });

    return () => {
      cancelled = true;
      clearTimeout(quiet);
      unsubscribe();
      handle?.destroy();
    };
  }, [id, ready, store, slideIndex]);

  return <div ref={containerRef} className="h-full w-full" />;
}
