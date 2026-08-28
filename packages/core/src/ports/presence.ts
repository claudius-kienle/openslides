export interface Point { x: number; y: number; }

/**
 * The presence port.
 *
 * Who else is in the deck, where they are, and what they have selected — none of
 * which belongs in the document. Selection is the clearest case: if it lived in
 * the CRDT, one person's marquee would sync to everyone and land in everyone's
 * undo stack. It travels here instead, over a channel that is explicitly
 * ephemeral and last-writer-wins.
 *
 * A single-player store has no presence at all, so `DeckStore.presence` is
 * optional and the editor renders nothing when it is absent.
 */
export interface PeerUser {
  id: string;
  name: string;
  /** CSS colour, used for the avatar, the cursor and the selection outline. */
  colour: string;
}

export interface LocalPresence {
  user: PeerUser;
  /** Which slide this person is looking at; peers elsewhere are not drawn. */
  slideId: string | null;
  selection: string[];
  /** Pointer position in logical canvas coordinates, or null when it left. */
  cursor: Point | null;
}

export interface Peer extends LocalPresence {
  /** Assigned by the transport; unique per connection, not per person. */
  clientId: number;
}

export type ConnectionStatus = 'offline' | 'connecting' | 'connected';

export interface PresencePort {
  status(): ConnectionStatus;
  /** Everyone except you. */
  peers(): Peer[];
  /** Merged into the local state; omitted fields keep their previous value. */
  setLocalPresence(patch: Partial<LocalPresence>): void;
  subscribe(listener: () => void): () => void;
}
