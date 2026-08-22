import { createStore, type StoreApi } from 'zustand/vanilla';

/**
 * Local, per-user interface state: selection, zoom, which element is being
 * text-edited, which slide is open.
 *
 * None of this belongs in the document. Putting selection in the CRDT is the
 * classic collaborative-editor bug — one user's marquee appearing on everybody
 * else's screen — so the split is enforced structurally: the document lives
 * behind `DeckStore`, and everything here is deliberately not shared.
 *
 * Created per editor instance rather than as a module singleton, so two editors
 * can coexist on one page.
 */
export interface UIState {
  currentSlideId: string | null;
  selection: string[];
  /** Element currently in text-edit mode; transforms are disabled for it. */
  editingElementId: string | null;
  zoom: number;
  zoomMode: 'fit' | 'manual';
  /**
   * Copied elements, as the serialised clipboard payload. Held here rather than
   * relying on the system clipboard, which needs a permission the browser may
   * refuse; `copy` writes to both and `paste` prefers whichever it can read.
   */
  clipboard: string | null;
  panels: { slides: boolean; inspector: boolean };
  /** The keyboard-shortcut sheet, opened from the toolbar or with `?`. */
  shortcutsOpen: boolean;

  setCurrentSlide(slideId: string | null): void;
  setSelection(ids: string[]): void;
  toggleSelection(id: string, additive: boolean): void;
  clearSelection(): void;
  setEditingElement(id: string | null): void;
  setZoom(zoom: number, mode?: UIState['zoomMode']): void;
  setClipboard(payload: string | null): void;
  togglePanel(panel: keyof UIState['panels']): void;
  setShortcutsOpen(open: boolean): void;
}

export type UIStore = StoreApi<UIState>;

export function createUIStore(initial?: Partial<Pick<UIState, 'currentSlideId'>>): UIStore {
  return createStore<UIState>((set) => ({
    currentSlideId: initial?.currentSlideId ?? null,
    selection: [],
    editingElementId: null,
    zoom: 1,
    zoomMode: 'fit',
    clipboard: null,
    panels: { slides: true, inspector: true },
    shortcutsOpen: false,

    setCurrentSlide: (currentSlideId) =>
      set({ currentSlideId, selection: [], editingElementId: null }),

    setSelection: (selection) => set({ selection }),

    toggleSelection: (id, additive) =>
      set((state) => {
        if (!additive) return { selection: [id] };
        return state.selection.includes(id)
          ? { selection: state.selection.filter((s) => s !== id) }
          : { selection: [...state.selection, id] };
      }),

    clearSelection: () => set({ selection: [], editingElementId: null }),
    setEditingElement: (editingElementId) => set({ editingElementId }),
    setZoom: (zoom, zoomMode = 'manual') => set({ zoom, zoomMode }),
    setClipboard: (clipboard) => set({ clipboard }),
    togglePanel: (panel) =>
      set((state) => ({ panels: { ...state.panels, [panel]: !state.panels[panel] } })),
    setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  }));
}
