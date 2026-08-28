import type { CollaborativeDeck } from '@openslides/store-yjs';
import { CloudOff, Eye, MonitorPlay, Share2 } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api, type DeckRole } from '../api.ts';
import { Logo } from '../Logo.tsx';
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
 * It carries the deck's name, who you are, and the two things a person wants
 * from a deck that other people can see: sharing it, and presenting it. When
 * this account may only watch, that is said here too — a badge, not a silently
 * different interface.
 */
/**
 * Where presenting a deck starts.
 *
 * The slide index rather than none at all: a person who presses Present on
 * slide twelve is talking about slide twelve, and a presentation that opens on
 * the title slide makes them navigate back in front of an audience.
 */
export function presentHref(deckId: string, slideIndex: number): string {
  return `#/present?id=${deckId}${slideIndex > 0 ? `&slide=${slideIndex}` : ''}`;
}

export interface EditorHeaderProps {
  store: CollaborativeDeck;
  deckId: string;
  role: DeckRole;
  /** The slide the editor has open, so Present starts there. */
  currentSlideId?: string | null;
  /** The server could not be reached; this is the local copy of the deck. */
  offline?: boolean;
  account: { email: string; name?: string | null };
}

export function EditorHeader({
  store,
  deckId,
  role,
  currentSlideId,
  offline = false,
  account,
}: EditorHeaderProps) {
  const deck = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const [sharing, setSharing] = useState(false);
  const readOnly = role === 'viewer';
  const slideIndex = Math.max(
    0,
    store.slides.toArray().findIndex(
      (slide) => 'getAttribute' in slide && slide.getAttribute('data-os-slide-id') === currentSlideId,
    ),
  );

  return (
    <header className="flex flex-none items-center gap-3 border-b border-[#1e2430] bg-[#0f1117] px-3 py-1.5">
      <a href="#/decks" className="text-sm text-slate-200 hover:text-white">
        <Logo size={22} />
      </a>

      <DeckTitle
        title={deck.title}
        readOnly={readOnly}
        onRename={(title) => {
          store.transact(() => store.meta.set('title', title), { coalesceKey: 'title' });
          // The library lists the server's copy of the name, so it has to hear
          // about this too — but not on every keystroke.
          queueRename(deckId, title);
        }}
      />

      {readOnly && (
        <span className="flex items-center gap-1 rounded bg-[#1a2130] px-2 py-0.5 text-xs text-slate-400">
          <Eye size={12} /> View only
        </span>
      )}

      {offline && (
        <span
          className="flex items-center gap-1 rounded bg-[#1a2130] px-2 py-0.5 text-xs text-amber-400"
          title="Your changes are saved in this browser and will sync when the server is back"
        >
          <CloudOff size={12} /> Offline
        </span>
      )}

      <div className="flex-1" />

      <button
        type="button"
        onClick={() => setSharing(true)}
        className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm text-slate-300 hover:bg-[#1a2130]"
      >
        <Share2 size={14} /> Share
      </button>

      <a
        href={presentHref(deckId, slideIndex)}
        target="_blank"
        rel="noreferrer"
        title="Present from this slide (F5)"
        className="flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-1 text-sm font-medium text-blue-50 hover:bg-blue-600"
      >
        <MonitorPlay size={14} /> Present
      </a>

      <AccountMenu email={account.email} name={account.name ?? undefined} />

      <ShareDialog deckId={deckId} open={sharing} onOpenChange={setSharing} />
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
