import { createCollaborativeDeck, type CollaborativeDeck, type CollabOptions } from '@openslides/store-yjs';

export function serverDeckKey(id: string): string { return `openslides-deck-v2-${id}`; }

export function collabUrl(location: Pick<Location, 'protocol' | 'host'>, configured?: string): string {
  if (configured) return configured;
  return `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/collab`;
}

export interface CreateHtmlStoreOptions {
  persistenceKey?: string;
  title?: string;
  room?: string | null;
  token?: string | (() => Promise<string>);
  url?: string;
}

export function createHtmlStore(options: CreateHtmlStoreOptions = {}): CollaborativeDeck {
  const collab: CollabOptions | undefined = options.room ? {
    url: options.url ?? collabUrl(window.location, import.meta.env.VITE_COLLAB_URL),
    room: options.room,
    token: options.token,
  } : undefined;
  return createCollaborativeDeck({ persistenceKey: options.persistenceKey, title: options.title, collab });
}
