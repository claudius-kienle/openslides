import type { DeckStore, PeerUser } from '@openslides/core';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { ChevronDown, MonitorPlay } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';

/**
 * The application's own chrome, above the editor's.
 *
 * What was here before was a developer's navigation bar — links to `edit`,
 * `present` and the parity view, plus a line about IndexedDB. Useful while
 * building the thing, and confusing for anyone opening it to make a deck: the
 * first row of the product told them about its test harness.
 *
 * This is the row those users expect instead: what the deck is called, and how
 * to present it. The parity view still exists at `#/parity` for the screenshot
 * test — it is simply no longer the second thing you see.
 */
export interface EditorHeaderProps {
  store: DeckStore;
  /** Deck name from the URL, carried through to the presentation. */
  deckName: string | null;
  /** IndexedDB key, for the reset action. */
  storageKey: string;
  /** A throwaway document has nothing for the presentation route to open. */
  ephemeral: boolean;
  room: string | null;
  user: PeerUser;
}

export function EditorHeader({
  store,
  deckName,
  storageKey,
  ephemeral,
  room,
  user,
}: EditorHeaderProps) {
  const deck = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const presentUrl = `#/present${deckName ? `?deck=${encodeURIComponent(deckName)}` : ''}`;

  return (
    <header className="flex flex-none items-center gap-3 border-b border-[#1e2430] bg-[#0f1117] px-3 py-1.5">
      <span className="select-none text-sm font-semibold text-slate-200">openslides</span>

      <DeckTitle
        title={deck.meta.title}
        onRename={(title) => store.apply([{ kind: 'meta.patch', patch: { title } }])}
      />

      <div className="flex-1" />

      {room && (
        <span className="hidden text-xs text-slate-500 sm:inline">
          shared as <span style={{ color: user.colour }}>{user.name}</span>
        </span>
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
                indexedDB.deleteDatabase(storageKey);
                window.location.reload();
              }}
            >
              Reset this deck to the fixture
            </Dropdown.Item>
            <Dropdown.Separator className="my-1 h-px bg-[#1e2430]" />
            <Dropdown.Label className="px-2 py-1 text-xs text-slate-500">
              {ephemeral ? 'Throwaway — nothing is saved' : 'Saved in this browser'}
            </Dropdown.Label>
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>
    </header>
  );
}

/**
 * The title, edited in place. It is a real input rather than a
 * `contentEditable` heading so that selecting, tabbing and screen readers all
 * behave the way they do everywhere else.
 */
function DeckTitle({ title, onRename }: { title: string; onRename(title: string): void }) {
  const [draft, setDraft] = useState(title);
  const [editing, setEditing] = useState(false);

  // A collaborator can rename the deck while you are not typing in the box.
  useEffect(() => {
    if (!editing) setDraft(title);
  }, [title, editing]);

  return (
    <input
      aria-label="Deck title"
      className="min-w-24 max-w-96 flex-none rounded-md border border-transparent bg-transparent px-2 py-0.5 text-sm text-slate-200 hover:border-[#2a3446] focus:border-[#2a3446] focus:outline-none"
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
