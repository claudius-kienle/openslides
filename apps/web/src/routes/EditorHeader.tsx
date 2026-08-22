import type { DeckStore, PeerUser } from '@openslides/core';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { ChevronDown, Eye, MonitorPlay, Share2 } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api, type DeckRole } from '../api.ts';
import { AccountMenu } from './DecksRoute.tsx';
import { ShareDialog } from './ShareDialog.tsx';

/**
 * The application's own chrome, above the editor's.
 *
 * What was here before was a developer's navigation bar — links to `edit`,
 * `present` and the parity view, plus a line about IndexedDB. Useful while
 * building the thing, and confusing for anyone opening it to make a deck: the
 * first row of the product told them about its test harness.
 *
 * It now serves both kinds of document. A local deck gets its name, a Present
 * button and the reset action it always had. A deck that belongs to an account
 * gets sharing, the account menu, and — when this person may only watch — the
 * one piece of chrome that has to be unmissable: a badge saying so.
 */
export interface EditorHeaderProps {
  store: DeckStore;
  /** Where the Present button goes. The route knows how its deck is addressed. */
  presentUrl: string;
  /** Set for a deck that lives on the server; enables sharing and renaming it. */
  deckId?: string;
  role?: DeckRole;
  account?: { email: string; name?: string | null };
  /** IndexedDB key, for the local reset action. */
  storageKey?: string;
  /** A throwaway document has nothing for the presentation route to open. */
  ephemeral?: boolean;
  room: string | null;
  user: PeerUser;
}

export function EditorHeader({
  store,
  presentUrl,
  deckId,
  role,
  account,
  storageKey,
  ephemeral = false,
  room,
  user,
}: EditorHeaderProps) {
  const deck = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [sharing, setSharing] = useState(false);
  const readOnly = role === 'viewer';

  return (
    <header className="flex flex-none items-center gap-3 border-b border-[#1e2430] bg-[#0f1117] px-3 py-1.5">
      <a
        href={account ? '#/decks' : '#/edit'}
        className="select-none text-sm font-semibold text-slate-200 hover:text-white"
      >
        openslides
      </a>

      <DeckTitle
        title={deck.meta.title}
        readOnly={readOnly}
        onRename={(title) => {
          store.apply([{ kind: 'meta.patch', patch: { title } }]);
          // The library lists the server's copy of the name, so it has to hear
          // about this too — but not on every keystroke.
          if (deckId) queueRename(deckId, title);
        }}
      />

      {readOnly && (
        <span className="flex items-center gap-1 rounded bg-[#1a2130] px-2 py-0.5 text-xs text-slate-400">
          <Eye size={12} /> View only
        </span>
      )}

      <div className="flex-1" />

      {room && !account && (
        <span className="hidden text-xs text-slate-500 sm:inline">
          shared as <span style={{ color: user.colour }}>{user.name}</span>
        </span>
      )}

      {deckId && (
        <button
          type="button"
          onClick={() => setSharing(true)}
          className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm text-slate-300 hover:bg-[#1a2130]"
        >
          <Share2 size={14} /> Share
        </button>
      )}

      <a
        href={ephemeral ? undefined : presentUrl}
        target="_blank"
        rel="noreferrer"
        aria-disabled={ephemeral || undefined}
        title={
          ephemeral
            ? 'A throwaway document is not saved, so there is nothing to present'
            : 'Open this deck in reveal.js'
        }
        className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium ${
          ephemeral
            ? 'pointer-events-none bg-[#1a2130] text-slate-600'
            : 'bg-blue-700 text-blue-50 hover:bg-blue-600'
        }`}
      >
        <MonitorPlay size={14} /> Present
      </a>

      {account ? (
        <AccountMenu email={account.email} name={account.name ?? undefined} />
      ) : (
        <LocalDeckMenu storageKey={storageKey} ephemeral={ephemeral} />
      )}

      {deckId && <ShareDialog deckId={deckId} open={sharing} onOpenChange={setSharing} />}
    </header>
  );
}

/** Renaming is one action to a person and many keystrokes to a server. */
const RENAME_QUIET_MS = 600;
let renameTimer: ReturnType<typeof setTimeout> | undefined;

function queueRename(deckId: string, title: string): void {
  clearTimeout(renameTimer);
  renameTimer = setTimeout(() => {
    void api.renameDeck(deckId, title).catch(() => {
      // The document already has the name; the library is allowed to lag.
    });
  }, RENAME_QUIET_MS);
}

function LocalDeckMenu({ storageKey, ephemeral }: { storageKey?: string; ephemeral: boolean }) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>
        <button
          type="button"
          aria-label="Deck menu"
          className="rounded-md px-1.5 py-1 text-slate-400 hover:bg-[#1a2130] hover:text-slate-200"
        >
          <ChevronDown size={16} />
        </button>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          align="end"
          sideOffset={6}
          className="min-w-52 rounded-md border border-[#2a3446] bg-[#0f1117] p-1 text-sm text-slate-300 shadow-xl"
        >
          <Dropdown.Item
            className="cursor-pointer rounded px-2 py-1.5 outline-none data-[highlighted]:bg-[#1a2130]"
            onSelect={() => {
              window.location.hash = '#/decks';
            }}
          >
            Sign in for shared decks
          </Dropdown.Item>
          {storageKey && (
            <Dropdown.Item
              className="cursor-pointer rounded px-2 py-1.5 outline-none data-[highlighted]:bg-[#1a2130]"
              onSelect={() => {
                indexedDB.deleteDatabase(storageKey);
                window.location.reload();
              }}
            >
              Reset this deck to the fixture
            </Dropdown.Item>
          )}
          <Dropdown.Separator className="my-1 h-px bg-[#1e2430]" />
          <Dropdown.Label className="px-2 py-1 text-xs text-slate-500">
            {ephemeral ? 'Throwaway — nothing is saved' : 'Saved in this browser'}
          </Dropdown.Label>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

/**
 * The title, edited in place. It is a real input rather than a
 * `contentEditable` heading so that selecting, tabbing and screen readers all
 * behave the way they do everywhere else.
 */
function DeckTitle({
  title,
  readOnly,
  onRename,
}: {
  title: string;
  readOnly: boolean;
  onRename(title: string): void;
}) {
  const [draft, setDraft] = useState(title);
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(editing);
  editingRef.current = editing;

  // A collaborator can rename the deck while you are not typing in the box.
  useEffect(() => {
    if (!editingRef.current) setDraft(title);
  }, [title]);

  return (
    <input
      aria-label="Deck title"
      readOnly={readOnly}
      className={`min-w-24 max-w-96 flex-none rounded-md border border-transparent bg-transparent px-2 py-0.5 text-sm text-slate-200 focus:outline-none ${
        readOnly ? 'cursor-default' : 'hover:border-[#2a3446] focus:border-[#2a3446]'
      }`}
      size={Math.max(12, Math.min(40, draft.length + 1))}
      value={draft}
      onFocus={() => setEditing(true)}
      onChange={(event) => {
        setDraft(event.target.value);
        onRename(event.target.value);
      }}
      onBlur={() => setEditing(false)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
}
