import type {
  ConnectionStatus,
  LocalPresence,
  Peer,
  PresencePort,
} from '@openslides/core';
import type { Awareness } from 'y-protocols/awareness';

/**
 * `PresencePort` over a Yjs awareness instance.
 *
 * Awareness is exactly the right transport for this: last-writer-wins per
 * client, dropped automatically when a connection goes away, and never part of
 * the document's history. Everything here is ephemeral by construction, which is
 * the property that keeps one person's selection out of everyone's undo stack.
 */
export interface AwarenessPresenceOptions {
  awareness: Awareness;
  /** Reported by the provider; awareness itself knows nothing about sockets. */
  status: () => ConnectionStatus;
  onStatusChange: (listener: () => void) => () => void;
}

export function createAwarenessPresence({
  awareness,
  status,
  onStatusChange,
}: AwarenessPresenceOptions): PresencePort & { destroy(): void } {
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of listeners) listener();
  };

  awareness.on('change', notify);
  const unsubscribeStatus = onStatusChange(notify);

  return {
    status,

    peers() {
      const peers: Peer[] = [];
      for (const [clientId, state] of awareness.getStates()) {
        if (clientId === awareness.clientID) continue;
        const presence = state as Partial<LocalPresence> | undefined;
        // A client that has connected but not yet announced itself has no user;
        // showing it would flash an anonymous avatar on every page load.
        if (!presence?.user) continue;
        peers.push({
          clientId,
          user: presence.user,
          slideId: presence.slideId ?? null,
          selection: presence.selection ?? [],
          cursor: presence.cursor ?? null,
        });
      }
      return peers;
    },

    setLocalPresence(patch) {
      const current = (awareness.getLocalState() ?? {}) as Partial<LocalPresence>;
      awareness.setLocalState({ ...current, ...patch });
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    destroy() {
      awareness.off('change', notify);
      unsubscribeStatus();
      listeners.clear();
    },
  };
}
