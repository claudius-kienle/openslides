import { HtmlDeckEditor } from '@openslides/editor';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError, type DeckRole } from '../api.ts';
import { serverDeckKey } from '../html-deck-store.ts';
import { useHashParams } from '../hash.ts';
import { accountIdentity } from '../identity.ts';
import { useRequiredSession } from '../session.ts';
import { useHtmlStore } from '../use-html-store.ts';
import { EditorHeader, presentHref } from './EditorHeader.tsx';

/**
 * The editor, on a deck that belongs to an account.
 *
 * The server decides what this person may do with it, and hands out a ticket
 * that says the same thing to the socket. Everything below is about getting
 * that answer before the document is opened — see `ServerDeckEditor` for why
 * the order matters.
 */
export function EditRoute() {
  const params = useHashParams();
  const id = params.get('id');
  const { user, pending } = useRequiredSession();

  // `#/edit` with no deck is not a document, it is somebody's bookmark from
  // before they had a library.
  useEffect(() => {
    if (!pending && user && !id) window.location.hash = '#/decks';
  }, [pending, user, id]);

  const access = useDeckAccess(id, Boolean(user));

  if (pending || !user || !id) return <Loading />;
  if (access.status === 'denied') return <NoAccess reason={access.reason} />;
  if (access.status === 'loading') return <Loading />;

  return (
    <ServerDeckEditor
      id={id}
      role={access.role}
      title={access.title}
      offline={access.offline}
      account={user}
      /* `?seed=example` fills a brand-new deck with the example document. It
         applies only while the deck is still empty — seeding is what the store
         does with an empty room — so it cannot overwrite anybody's work. */
      seed={params.get('seed') === 'example' ? 'example' : 'empty'}
    />
  );
}

type Access =
  | { status: 'loading' }
  | { status: 'denied'; reason: string }
  | { status: 'ready'; role: DeckRole; title: string; offline: boolean };

/**
 * What this person may do with this deck.
 *
 * The role is remembered per deck, and that cache is not an optimisation: with
 * every document living on the server, an unreachable server would otherwise
 * mean an editor that refuses to open a deck whose contents are sitting in this
 * browser's own storage. Offline, the last known answer is used and the header
 * says so. It is not a security decision — the socket is what enforces the
 * role, and it is not connected.
 */
function useDeckAccess(id: string | null, signedIn: boolean): Access {
  const [access, setAccess] = useState<Access>({ status: 'loading' });

  useEffect(() => {
    if (!id || !signedIn) return;
    let alive = true;

    api
      .getDeck(id)
      .then((detail) => {
        rememberRole(id, detail.role);
        if (alive)
          setAccess({ status: 'ready', role: detail.role, title: detail.deck.title, offline: false });
      })
      .catch((cause: unknown) => {
        if (!alive) return;

        if (cause instanceof ApiError) {
          forgetRole(id);
          setAccess({
            status: 'denied',
            reason:
              cause.status === 404
                ? 'This deck does not exist, or nobody has shared it with you.'
                : cause.message,
          });
          return;
        }

        const remembered = rememberedRole(id);
        setAccess(
          remembered
            ? { status: 'ready', role: remembered, title: '', offline: true }
            : {
                status: 'denied',
                reason: 'The server cannot be reached, and this deck has not been opened here before.',
              },
        );
      });

    return () => {
      alive = false;
    };
  }, [id, signedIn]);

  return access;
}

const ROLE_KEY = (id: string): string => `openslides-role-${id}`;

function rememberRole(id: string, role: DeckRole): void {
  try {
    localStorage.setItem(ROLE_KEY(id), role);
  } catch {
    // Private browsing. The deck still opens; it just will not open offline.
  }
}

function rememberedRole(id: string): DeckRole | null {
  try {
    const stored = localStorage.getItem(ROLE_KEY(id));
    return stored === 'owner' || stored === 'editor' || stored === 'viewer' ? stored : null;
  } catch {
    return null;
  }
}

function forgetRole(id: string): void {
  try {
    localStorage.removeItem(ROLE_KEY(id));
  } catch {
    // Nothing to do, and nothing that should stop the page rendering.
  }
}

function ServerDeckEditor({
  id,
  role,
  title,
  offline,
  account,
  seed,
}: {
  id: string;
  role: DeckRole;
  /** The library's name for this deck, used only if this client seeds it. */
  title: string;
  offline: boolean;
  account: { id: string; name?: string | null; email: string };
  seed: 'empty' | 'example';
}) {
  /**
   * A fresh ticket per connection attempt rather than one held for the session:
   * it keeps the window in which a revoked collaborator can still reconnect
   * down to the life of a single ticket.
   */
  const token = useMemo(() => () => api.ticket(id).then((issued) => issued.token), [id]);

  /*
   * The document is opened only once the role is known. Opening it earlier —
   * with the room still resolving — would seed a *local* empty deck under this
   * deck's key, and that seed would then merge into the real document as an
   * extra blank slide belonging to nobody.
   */
  const { store, ready } = useHtmlStore({
    persistenceKey: serverDeckKey(id),
    title,
    room: `deck:${id}`,
    token,
  });

  const user = useMemo(() => accountIdentity(account), [account]);

  /**
   * Which slide is open, so that both ways of presenting — the header's button
   * and F5 — start on it. The editor announces it; nothing here reaches into
   * the editor's interface state to find out.
   */
  const [currentSlideId, setCurrentSlideId] = useState<string | null>(null);

  /**
   * Where a dropped image goes: this deck's assets, on the server that already
   * decides who may write to it. The editor is handed a function and learns
   * nothing about the API.
   */
  const uploadImage = useCallback(
    async (file: File) => {
      const asset = await api.uploadAsset(id, file);
      // The server's dimensions, not the browser's: an oversized photograph is
      // scaled down on the way in, and the element should be the shape of what
      // was actually stored.
      return { src: asset.url, width: asset.width, height: asset.height };
    },
    [id],
  );

  const present = useCallback(
    (slideId: string) => {
      const index = Math.max(
        0,
        (store?.slides.toArray() ?? []).findIndex(
          (slide) => slide instanceof Object && 'getAttribute' in slide &&
            (slide as { getAttribute(name: string): string | undefined }).getAttribute('data-os-slide-id') === slideId,
        ),
      );
      // A tab of its own, as the button does: presenting should not close the
      // document somebody is still editing.
      window.open(presentHref(id, index), '_blank', 'noreferrer');
    },
    [id, store],
  );

  if (!ready || !store) return <Loading />;

  return (
    <div className="flex h-full flex-col">
      <EditorHeader
        store={store}
        deckId={id}
        role={role}
        currentSlideId={currentSlideId}
        offline={offline}
        account={account}
      />
      <div className="min-h-0 flex-1">
        <HtmlDeckEditor
          store={store}
          user={user}
          readOnly={role === 'viewer'}
          onPresent={present}
          uploadImage={uploadImage}
          onCurrentSlideChange={setCurrentSlideId}
        />
      </div>
    </div>
  );
}

function Loading() {
  return <div className="grid h-full place-items-center bg-[#0b0d12] text-slate-500">Loading deck…</div>;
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
