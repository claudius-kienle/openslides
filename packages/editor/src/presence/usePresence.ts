import type { ConnectionStatus, Peer, PeerUser, PresencePort } from '@openslides/core';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useEditor, useUI } from '../context.tsx';

/**
 * Reading and writing presence from React.
 *
 * `DeckStore.presence` is optional — a single-player store has none — so every
 * hook here degrades to nothing rather than throwing. That is what lets the same
 * editor run offline, in a test, or inside the parity screenshot without a
 * collaboration server anywhere in sight.
 */

const NO_PEERS: Peer[] = [];

export function usePresencePort(): PresencePort | null {
  const { store } = useEditor();
  return store.presence ?? null;
}

/**
 * Everyone else in the deck.
 *
 * `peers()` builds a fresh array on every call, so this keeps the last one in
 * state rather than reading it during render — `useSyncExternalStore` would see
 * a new snapshot each time and re-render without end.
 */
export function usePeers(): Peer[] {
  const presence = usePresencePort();
  const [peers, setPeers] = useState<Peer[]>(() => presence?.peers() ?? NO_PEERS);

  useEffect(() => {
    if (!presence) {
      setPeers(NO_PEERS);
      return;
    }
    setPeers(presence.peers());
    return presence.subscribe(() => setPeers(presence.peers()));
  }, [presence]);

  return peers;
}

export function useConnectionStatus(): ConnectionStatus {
  const presence = usePresencePort();

  const subscribe = useCallback(
    (listener: () => void) => presence?.subscribe(listener) ?? (() => {}),
    [presence],
  );
  const snapshot = useCallback((): ConnectionStatus => presence?.status() ?? 'offline', [presence]);

  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/**
 * Publishes who and where this client is.
 *
 * Everything published comes from the UI store, never from the document: the
 * whole point of the presence port is that a selection travels outside the CRDT.
 * The pointer is published separately by the canvas, which is the only component
 * that knows how to turn a screen position into logical coordinates.
 */
export function usePublishPresence(user: PeerUser | null): void {
  const presence = usePresencePort();
  const slideId = useUI((s) => s.currentSlideId);
  const selection = useUI((s) => s.selection);

  useEffect(() => {
    if (!presence || !user) return;
    // Identity and position go out together, so a peer is never announced
    // without a slide or drawn before it has a name.
    presence.setLocalPresence({ user, slideId, selection });
  }, [presence, user, slideId, selection]);
}
