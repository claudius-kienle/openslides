/**
 * The deck API.
 *
 * Thin on purpose: the server owns every decision about who may do what, and
 * this file exists so that the routes read as intentions rather than as fetch
 * calls. Anything other than 2xx throws, including 401 — a signed-out person
 * hitting a deck route is a routing bug, not a state the components handle.
 */
export type DeckRole = 'owner' | 'editor' | 'viewer';

export interface Deck {
  id: string;
  title: string;
  ownerId: string;
  createdAt: number;
  updatedAt: number;
}

export interface DeckSummary extends Deck {
  role: DeckRole;
  ownerName: string;
}

export interface Member {
  userId: string;
  name: string;
  email: string;
  role: DeckRole;
}

export interface Invite {
  email: string;
  role: DeckRole;
  createdAt: number;
}

export interface DeckDetail {
  deck: Deck;
  role: DeckRole;
  members: Member[];
  invites: Invite[];
}

export interface Ticket {
  token: string;
  role: DeckRole;
  room: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers,
  });

  const body = (await response.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
  if (!response.ok) throw new ApiError(response.status, body.error ?? response.statusText);
  return body as T;
}

export const api = {
  listDecks: () => request<{ decks: DeckSummary[] }>('/decks').then((body) => body.decks),

  createDeck: (title: string) =>
    request<{ deck: Deck }>('/decks', { method: 'POST', body: JSON.stringify({ title }) }).then(
      (body) => body.deck,
    ),

  getDeck: (id: string) => request<DeckDetail>(`/decks/${id}`),

  renameDeck: (id: string, title: string) =>
    request<{ deck: Deck }>(`/decks/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) }),

  deleteDeck: (id: string) => request<{ deleted: string }>(`/decks/${id}`, { method: 'DELETE' }),

  /** What the browser presents to the socket. Short-lived, and deck-specific. */
  ticket: (id: string) => request<Ticket>(`/decks/${id}/ticket`, { method: 'POST' }),

  share: (id: string, email: string, role: 'editor' | 'viewer') =>
    request<{ result: 'member' | 'invited'; notified: boolean; members: Member[]; invites: Invite[] }>(
      `/decks/${id}/members`,
      { method: 'POST', body: JSON.stringify({ email, role }) },
    ),

  setRole: (id: string, userId: string, role: 'editor' | 'viewer') =>
    request<{ members: Member[] }>(`/decks/${id}/members/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  /**
   * Uploads an image for a deck. The body is the file itself rather than a
   * multipart form: there is exactly one part, and `Content-Type` already says
   * what it is — which is also what the server validates it against.
   */
  uploadAsset: async (
    id: string,
    file: File,
  ): Promise<{ id: string; url: string; width: number; height: number }> => {
    const response = await fetch(`/api/decks/${id}/assets`, {
      method: 'POST',
      headers: { 'Content-Type': file.type },
      body: file,
    });
    const body = (await response.json().catch(() => ({}))) as {
      asset?: { id: string; url: string; width: number; height: number };
      error?: string;
    };
    if (!response.ok || !body.asset) {
      throw new ApiError(response.status, body.error ?? response.statusText);
    }
    return body.asset;
  },

  /** One call for both a member and a not-yet-accepted invitation. */
  unshare: (id: string, userIdOrEmail: string) =>
    request<{ members: Member[]; invites: Invite[] }>(
      `/decks/${id}/members/${encodeURIComponent(userIdOrEmail)}`,
      { method: 'DELETE' },
    ),
};
