import { DeckEditor } from '@openslides/editor';
import { deckKey } from '../deck-store.ts';
import { useHashParams } from '../hash.ts';
import { useFixtureStore } from '../use-store.ts';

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
  const { store, ready } = useFixtureStore({
    persistenceKey: fresh ? undefined : key,
    empty,
  });

  if (!ready || !store) return <Loading />;

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-none items-center gap-3 border-b border-[#1e2430] px-4 py-1.5 text-xs text-slate-500">
        <span>{fresh ? 'throwaway document · nothing is saved' : 'persisted locally · edits survive reload'}</span>
        <button
          type="button"
          className="rounded border border-[#2a3446] px-2 py-0.5 hover:text-slate-200"
          onClick={() => {
            indexedDB.deleteDatabase(key);
            window.location.reload();
          }}
        >
          Reset to fixture
        </button>
      </div>
      <div className="min-h-0 flex-1">
        <DeckEditor store={store} />
      </div>
    </div>
  );
}

function Loading() {
  return <div className="grid h-full place-items-center text-slate-500">Loading deck…</div>;
}
