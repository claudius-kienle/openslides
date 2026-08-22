import { DeckEditor } from '@openslides/editor';
import { useMemo } from 'react';
import { collabRoom, deckKey } from '../deck-store.ts';
import { useHashParams } from '../hash.ts';
import { loadIdentity } from '../identity.ts';
import { useFixtureStore } from '../use-store.ts';
import { EditorHeader } from './EditorHeader.tsx';

/**
 * The editor, on a document that persists locally. Collaboration is the same
 * store with a network provider attached — this route does not change.
 */
export function EditRoute() {
  // `#/edit?fresh` opens a throwaway document — used by the tests, and handy for
  // demoing without inheriting whatever is in the browser's storage.
  const params = useHashParams();
  const fresh = params.has('fresh');
  const empty = params.has('empty');
  const key = deckKey(params.get('deck'));
  // `#/edit?collab` joins a room; without it this route is exactly what it was
  // before collaboration existed.
  const room = collabRoom(params, key);
  const { store, ready } = useFixtureStore({
    persistenceKey: fresh ? undefined : key,
    empty,
    room,
  });

  // Read once per session: a new identity on every render would be a new peer
  // on every render.
  const user = useMemo(() => loadIdentity(), []);

  if (!ready || !store) return <Loading />;

  return (
    <div className="flex h-full flex-col">
      <EditorHeader
        store={store}
        deckName={params.get('deck')}
        storageKey={key}
        ephemeral={fresh}
        room={room}
        user={user}
      />
      <div className="min-h-0 flex-1">
        <DeckEditor store={store} user={room ? user : null} />
      </div>
    </div>
  );
}

function Loading() {
  return <div className="grid h-full place-items-center text-slate-500">Loading deck…</div>;
}
