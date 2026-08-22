import { DeckEditor } from '@openslides/editor';
import { useEffect, useMemo, useState } from 'react';
import { api, ApiError, type DeckRole } from '../api.ts';
import { useSession } from '../auth-client.ts';
import { collabRoom, deckKey, serverDeckKey } from '../deck-store.ts';
import { useHashParams } from '../hash.ts';
import { accountIdentity, loadIdentity } from '../identity.ts';
import { useFixtureStore } from '../use-store.ts';
import { EditorHeader } from './EditorHeader.tsx';

/**
 * The editor, in one of two modes.
 *
 * `#/edit?id=<uuid>` opens a deck that belongs to an account: the server says
 * what this person may do with it, and the socket is opened with a ticket that
 * says the same. `#/edit?deck=<name>` — and plain `#/edit` — is the local-first
 * path this application started with, and is deliberately untouched by
 * accounts: no session, no network, no permission to ask for.
 */
export function EditRoute() {
  const params = useHashParams();
  const id = params.get('id');

  return id ? <ServerDeck id={id} /> : <LocalDeck />;
}

function LocalDeck() {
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
    <Shell>
      <EditorHeader
        store={store}
        presentUrl={`#/present${params.get('deck') ? `?deck=${encodeURIComponent(params.get('deck') as string)}` : ''}`}
        storageKey={key}
        ephemeral={fresh}
        room={room}
        user={user}
      />
      <div className="min-h-0 flex-1">
        <DeckEditor store={store} user={room ? user : null} />
      </div>
    </Shell>
  );
}

type Access = { status: 'loading' } | { status: 'denied'; reason: string } | { status: 'ready'; role: DeckRole };

function ServerDeck({ id }: { id: string }) {
  const { data: session, isPending } = useSession();
  const [access, setAccess] = useState<Access>({ status: 'loading' });

  useEffect(() => {
    if (isPending) return;
    if (!session) {
      window.location.hash = `#/signin`;
      return;
    }

    let alive = true;
    api
      .getDeck(id)
      .then((detail) => alive && setAccess({ status: 'ready', role: detail.role }))
      .catch((cause: ApiError) =>
        alive
          ? setAccess({
              status: 'denied',
              reason:
                cause.status === 404
                  ? 'This deck does not exist, or nobody has shared it with you.'
                  : cause.message,
            })
          : undefined,
      );
    return () => {
      alive = false;
    };
  }, [id, isPending, session]);

  if (access.status === 'denied') return <NoAccess reason={access.reason} />;
  if (access.status === 'loading' || !session) return <Loading />;

  /*
   * The document is opened only once the room is known. Opening it earlier —
   * with the room still resolving — would seed a *local* empty deck under this
   * deck's key, and that seed would then merge into the real document as an
   * extra blank slide belonging to nobody.
   */
  return <ServerDeckEditor id={id} role={access.role} account={session.user} />;
}

function ServerDeckEditor({
  id,
  role,
  account,
}: {
  id: string;
  role: DeckRole;
  account: { id: string; name?: string | null; email: string };
}) {
  /**
   * A fresh ticket per connection attempt rather than one held for the session:
   * it keeps the window in which a revoked collaborator can still reconnect
   * down to the life of a single ticket.
   */
  const token = useMemo(() => () => api.ticket(id).then((issued) => issued.token), [id]);

  const { store, ready } = useFixtureStore({
    persistenceKey: serverDeckKey(id),
    empty: true,
    room: `deck:${id}`,
    token,
  });

  const user = useMemo(() => accountIdentity(account), [account]);

  if (!ready || !store) return <Loading />;

  return (
    <Shell>
      <EditorHeader
        store={store}
        presentUrl={`#/present?id=${id}`}
        deckId={id}
        role={role}
        account={account}
        room={`deck:${id}`}
        user={user}
      />
      <div className="min-h-0 flex-1">
        <DeckEditor store={store} user={user} readOnly={role === 'viewer'} />
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full flex-col">{children}</div>;
}

function Loading() {
  return <div className="grid h-full place-items-center text-slate-500">Loading deck…</div>;
}

function NoAccess({ reason }: { reason: string }) {
  return (
    <div className="grid h-full place-items-center bg-[#0b0d12] px-4 text-center">
      <div>
        <p className="text-sm text-slate-300">{reason}</p>
        <a href="#/decks" className="mt-3 inline-block text-xs text-slate-500 underline hover:text-slate-300">
          Back to your decks
        </a>
      </div>
    </div>
  );
}
