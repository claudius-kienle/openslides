import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { ChevronDown, MonitorPlay, Plus, Share2, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, type DeckSummary } from '../api.ts';
import { signOut } from '../auth-client.ts';
import { Logo } from '../Logo.tsx';
import { useRequiredSession } from '../session.ts';
import { ShareDialog } from './ShareDialog.tsx';

/**
 * The library: every deck this account can open.
 *
 * It is the first screen with a server behind it, and the first time a deck is
 * a thing that exists somewhere rather than a name in a URL. Decks shared with
 * you sit in the same list as your own, marked with the owner and what you may
 * do — a separate "shared with me" section would be a filing decision imposed
 * on someone who only wants to find the deck they were sent.
 */
export function DecksRoute() {
  const { user, pending } = useRequiredSession();
  const [decks, setDecks] = useState<DeckSummary[] | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    api
      .listDecks()
      .then(setDecks)
      .catch((cause: Error) => setError(cause.message));
  }, []);

  useEffect(() => {
    if (user) reload();
  }, [user, reload]);

  const create = async (seed?: 'example'): Promise<void> => {
    const deck = await api.createDeck(seed ? 'Example deck' : 'Untitled deck');
    window.location.hash = `#/edit?id=${deck.id}${seed ? '&seed=example' : ''}`;
  };

  if (pending || !user) return <Centered>Loading…</Centered>;

  return (
    <div className="h-full overflow-auto bg-[#0b0d12]">
      <header className="flex items-center gap-3 border-b border-[#1e2430] bg-[#0f1117] px-4 py-2">
        <Logo size={22} className="text-sm text-slate-200" />
        <div className="flex-1" />
        <AccountMenu email={user.email} name={user.name ?? undefined} />
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-10">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold text-slate-100">Your decks</h1>
          <div className="flex items-center gap-2">
            <a
              href="#/import"
              className="flex items-center gap-1.5 rounded-md border border-[#2a3446] px-3 py-1.5 text-sm text-slate-300 hover:bg-[#1a2130]"
            >
              <Upload size={14} /> Import
            </a>
            <button
              type="button"
              onClick={() => void create()}
              className="flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 text-sm font-medium text-blue-50 hover:bg-blue-600"
            >
              <Plus size={14} /> New deck
            </button>
          </div>
        </div>

        {error && <p className="mt-4 text-sm text-rose-400">{error}</p>}

        {decks?.length === 0 && (
          <div className="mt-10 rounded-lg border border-dashed border-[#2a3446] p-10 text-center">
            <p className="text-sm text-slate-500">Nothing here yet.</p>
            <button
              type="button"
              onClick={() => void create('example')}
              className="mt-3 text-sm text-slate-400 underline hover:text-slate-200"
            >
              Start from the example deck
            </button>
            <p className="mt-1 text-xs text-slate-600">
              — a couple of slides that show what the editor does.
            </p>
            <p className="mt-4 text-sm text-slate-500">
              Have one already?{' '}
              <a href="#/import" className="text-slate-400 underline hover:text-slate-200">
                Import a reveal.js deck or a slides.com export
              </a>
              .
            </p>
          </div>
        )}

        <ul className="mt-4 divide-y divide-[#1e2430]">
          {decks?.map((deck) => (
            <li key={deck.id} className="flex items-center gap-3 py-3">
              <a href={`#/edit?id=${deck.id}`} className="min-w-0 flex-1">
                <span className="block truncate text-sm text-slate-200 hover:text-white">
                  {deck.title}
                </span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  {deck.role === 'owner' ? 'Yours' : `${deck.ownerName} · ${ROLE_LABELS[deck.role]}`}
                  {' · '}
                  {relativeTime(deck.updatedAt)}
                </span>
              </a>

              <a
                href={`#/present?id=${deck.id}`}
                target="_blank"
                rel="noreferrer"
                title="Present"
                className="rounded p-1.5 text-slate-500 hover:bg-[#1a2130] hover:text-slate-200"
              >
                <MonitorPlay size={15} />
              </a>
              <button
                type="button"
                title="Share"
                onClick={() => setSharing(deck.id)}
                className="rounded p-1.5 text-slate-500 hover:bg-[#1a2130] hover:text-slate-200"
              >
                <Share2 size={15} />
              </button>
              {deck.role === 'owner' && (
                <button
                  type="button"
                  title="Delete deck"
                  onClick={async () => {
                    if (!confirm(`Delete "${deck.title}"? This cannot be undone.`)) return;
                    await api.deleteDeck(deck.id);
                    reload();
                  }}
                  className="rounded p-1.5 text-slate-500 hover:bg-[#1a2130] hover:text-rose-400"
                >
                  <Trash2 size={15} />
                </button>
              )}
            </li>
          ))}
        </ul>
      </main>

      {sharing && (
        <ShareDialog
          deckId={sharing}
          open
          onOpenChange={(open) => {
            if (!open) setSharing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

const ROLE_LABELS: Record<string, string> = {
  owner: 'Owner',
  editor: 'You can edit',
  viewer: 'You can view',
};

export function AccountMenu({ email, name }: { email: string; name?: string }) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>
        <button
          type="button"
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-slate-300 hover:bg-[#1a2130]"
        >
          {name || email}
          <ChevronDown size={14} />
        </button>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          align="end"
          sideOffset={6}
          className="min-w-52 rounded-md border border-[#2a3446] bg-[#0f1117] p-1 text-sm text-slate-300 shadow-xl"
        >
          <Dropdown.Label className="px-2 py-1 text-xs text-slate-500">{email}</Dropdown.Label>
          <Dropdown.Item
            className="cursor-pointer rounded px-2 py-1.5 outline-none data-[highlighted]:bg-[#1a2130]"
            onSelect={() => {
              window.location.hash = '#/decks';
            }}
          >
            Your decks
          </Dropdown.Item>
          <Dropdown.Separator className="my-1 h-px bg-[#1e2430]" />
          <Dropdown.Item
            className="cursor-pointer rounded px-2 py-1.5 outline-none data-[highlighted]:bg-[#1a2130]"
            onSelect={() => {
              void signOut().then(() => {
                window.location.hash = '#/';
              });
            }}
          >
            Sign out
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="grid h-full place-items-center text-sm text-slate-500">{children}</div>;
}

/** Enough precision to answer "did I touch this today"; no library for it. */
function relativeTime(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(at).toLocaleDateString();
}
