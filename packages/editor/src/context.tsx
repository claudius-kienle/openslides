import type { DeckStore, ImageUploader } from '@openslides/core';
import type { Deck, Slide } from '@openslides/schema';
import { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import type { CommandContext } from './commands.ts';
import type { UIState, UIStore } from './ui-state.ts';

/**
 * The two stores the editor runs on, kept rigorously apart:
 * the document (`DeckStore`, collaborative, undoable) and the interface
 * (`UIStore`, local, ephemeral).
 */
export interface EditorContextValue {
  store: DeckStore;
  ui: UIStore;
  /** The document may be read but not changed. See `DeckEditor`'s `readOnly`. */
  readOnly: boolean;
  /** What the application around the editor can be asked to do. */
  host: EditorHost;
}

/**
 * The few things the editor cannot do for itself.
 *
 * Presenting is navigation, and the editor has no routes — it is a component
 * that could be embedded in anything. So it asks, and a host that does not
 * answer simply has no Present command: `enabled` says so, and the shortcut
 * sheet stops advertising a key that would do nothing.
 */
export interface EditorHost {
  /** Open this deck in a presentation, starting at the given slide. */
  present?(slideId: string): void;
  /**
   * Where a dropped, pasted or chosen image goes. Without one the editor still
   * takes image URLs; it just cannot accept files.
   */
  uploadImage?: ImageUploader;
}

const EditorContext = createContext<EditorContextValue | null>(null);

export const EditorProvider = EditorContext.Provider;

export function useEditor(): EditorContextValue {
  const value = useContext(EditorContext);
  if (!value) throw new Error('useEditor must be used inside <DeckEditor>');
  return value;
}

/**
 * The document, as plain JSON. `DeckStore` guarantees snapshots share structure
 * between changes, so components re-render only when their own slide or element
 * actually changed.
 */
export function useDeck(): Deck {
  const { store } = useEditor();
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

export function useUI<T>(selector: (state: UIState) => T): T {
  const { ui } = useEditor();
  return useStore(ui, selector);
}

export function useCurrentSlide(): Slide | undefined {
  const deck = useDeck();
  const currentSlideId = useUI((s) => s.currentSlideId);
  return deck.slides.find((slide) => slide.id === currentSlideId) ?? deck.slides[0];
}

/**
 * Everything a command needs to decide whether it is available and to run.
 * Menus, the toolbar and the keyboard handler all take this and nothing else.
 */
export function useCommandContext(): CommandContext {
  const { store, ui, readOnly, host } = useEditor();
  const deck = useDeck();
  const slide = useCurrentSlide();
  const selection = useUI((s) => s.selection);

  return useMemo(
    () => ({ deck, slide, selection, store, ui, readOnly, host }),
    [deck, slide, selection, store, ui, readOnly, host],
  );
}

/** Whether this client may change the document. */
export function useReadOnly(): boolean {
  return useEditor().readOnly;
}
