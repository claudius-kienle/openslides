import type { DeckStore } from '@openslides/core';
import { mountDeckStyles } from '@openslides/render';
import { useEffect, useMemo, type ReactNode } from 'react';
import { Canvas, type CanvasProps } from './Canvas.tsx';
import { EditorProvider, useDeck, useEditor, useUI } from './context.tsx';
import type { ElementViewRegistry } from './elements/index.tsx';
import { createUIStore } from './ui-state.ts';
import './editor.css';

/**
 * The editor, as an embeddable component.
 *
 * It takes a `DeckStore` and nothing else: no knowledge of where the document
 * lives, whether it is collaborative, or how it is persisted. The host app
 * supplies the store and any chrome around it.
 */
export interface DeckEditorProps {
  store: DeckStore;
  /** Slide to open on. Defaults to the first slide in the document. */
  initialSlideId?: string;
  elementViews?: ElementViewRegistry;
  /** Chrome rendered above the canvas. Defaults to a minimal toolbar. */
  toolbar?: ReactNode;
  canvas?: Omit<CanvasProps, 'elementViews'>;
  className?: string;
}

export function DeckEditor({
  store,
  initialSlideId,
  elementViews,
  toolbar,
  canvas,
  className,
}: DeckEditorProps) {
  const ui = useMemo(() => createUIStore({ currentSlideId: initialSlideId ?? null }), [initialSlideId]);

  // The canvas draws the deck, so it needs the deck's stylesheet — the same one
  // the presentation engine mounts. Without it elements have no positioning at
  // all and the canvas silently degrades to document flow.
  useEffect(() => {
    mountDeckStyles();
  }, []);
  const context = useMemo(() => ({ store, ui }), [store, ui]);

  return (
    <EditorProvider value={context}>
      <div className={`os-editor${className ? ` ${className}` : ''}`}>
        <SlideBootstrap />
        <EditorHotkeys />
        {toolbar ?? <DefaultToolbar />}
        <Canvas elementViews={elementViews} {...canvas} />
      </div>
    </EditorProvider>
  );
}

/** Opens the first slide once the document has loaded. */
function SlideBootstrap() {
  const deck = useDeck();
  const { ui } = useEditor();
  const currentSlideId = useUI((s) => s.currentSlideId);

  useEffect(() => {
    const exists = deck.slides.some((slide) => slide.id === currentSlideId);
    if (!exists && deck.slides[0]) ui.getState().setCurrentSlide(deck.slides[0].id);
  }, [deck.slides, currentSlideId, ui]);

  return null;
}

function EditorHotkeys() {
  const { store, ui } = useEditor();
  const deck = useDeck();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const state = ui.getState();
      if (state.editingElementId) return;

      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || target?.closest('input, textarea')) return;

      const meta = event.metaKey || event.ctrlKey;

      if (meta && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) store.redo();
        else store.undo();
        return;
      }

      if ((event.key === 'Delete' || event.key === 'Backspace') && state.selection.length > 0) {
        event.preventDefault();
        const slideId = state.currentSlideId;
        if (!slideId) return;
        store.apply(state.selection.map((elementId) => ({ kind: 'element.remove', slideId, elementId })));
        state.clearSelection();
        return;
      }

      if (event.key === 'Escape') state.clearSelection();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store, ui, deck]);

  return null;
}

function DefaultToolbar() {
  const { store, ui } = useEditor();
  const deck = useDeck();
  const currentSlideId = useUI((s) => s.currentSlideId);
  const zoom = useUI((s) => s.zoom);

  const index = Math.max(0, deck.slides.findIndex((slide) => slide.id === currentSlideId));
  const go = (delta: number): void => {
    const next = deck.slides[Math.min(deck.slides.length - 1, Math.max(0, index + delta))];
    if (next) ui.getState().setCurrentSlide(next.id);
  };

  return (
    <div className="os-toolbar">
      <div className="os-toolbar__group">
        <button type="button" onClick={() => go(-1)} disabled={index === 0}>
          ‹
        </button>
        <span className="os-toolbar__label">
          {index + 1} / {deck.slides.length}
        </span>
        <button type="button" onClick={() => go(1)} disabled={index >= deck.slides.length - 1}>
          ›
        </button>
      </div>

      <div className="os-toolbar__group">
        <button type="button" onClick={() => store.undo()}>
          Undo
        </button>
        <button type="button" onClick={() => store.redo()}>
          Redo
        </button>
      </div>

      <div className="os-toolbar__group">
        <span className="os-toolbar__label">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => ui.getState().setZoom(zoom, 'fit')}>
          Fit
        </button>
      </div>
    </div>
  );
}
