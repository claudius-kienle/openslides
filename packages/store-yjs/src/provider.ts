import { HocuspocusProvider } from '@hocuspocus/provider';
import type * as Y from 'yjs';

/**
 * The websocket connection, attached to a document that already exists.
 *
 * This is the whole of what "adding collaboration" means to the architecture:
 * the store still owns the `Y.Doc`, IndexedDB still persists it locally, and the
 * provider is one more thing observing the same document. Nothing above the
 * `DeckStore` port is aware it happened.
 */
export interface CollabOptions {
  /** Websocket endpoint of the collaboration server. */
  url: string;
  /** Document name on that server — one room per deck. */
  room: string;
  /**
   * What the server is shown on connect. A function is re-invoked on every
   * reconnection, which is how a short-lived ticket survives an outage longer
   * than the ticket itself.
   */
  token?: string | (() => Promise<string>);
}

export function connectProvider(doc: Y.Doc, options: CollabOptions): HocuspocusProvider {
  return new HocuspocusProvider({
    url: options.url,
    name: options.room,
    token: options.token,
    // The local document is already authoritative for this client: it loaded
    // from IndexedDB before the socket opened, and Yjs merges the server's state
    // into it when that arrives. Nothing here waits for the network.
    document: doc,
  });
}
