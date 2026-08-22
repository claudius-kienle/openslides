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

  setCurrentSlide(slideId: string | null): void;
  setSelection(ids: string[]): void;
  toggleSelection(id: string, additive: boolean): void;
  clearSelection(): void;
  setEditingElement(id: string | null): void;
  setZoom(zoom: number, mode?: UIState['zoomMode']): void;
}

export type UIStore = StoreApi<UIState>;

export function createUIStore(initial?: Partial<Pick<UIState, 'currentSlideId'>>): UIStore {
  return createStore<UIState>((set) => ({
    currentSlideId: initial?.currentSlideId ?? null,
    selection: [],
    editingElementId: null,
    zoom: 1,
    zoomMode: 'fit',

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
  }));
}
