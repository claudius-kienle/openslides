import type { DeckStore, PeerUser } from '@openslides/core';
import { mountDeckStyles } from '@openslides/render';
import * as Tooltip from '@radix-ui/react-tooltip';
import { useEffect, useMemo, type ReactNode } from 'react';
import { Canvas, type CanvasProps } from './Canvas.tsx';
import { CanvasContextMenu } from './ContextMenu.tsx';
import { EditorProvider, useCommandContext, useDeck, useEditor, useUI } from './context.tsx';
import type { ElementViewRegistry } from './elements/index.tsx';
import { useHotkeys } from './hotkeys.ts';
import { FormatBar } from './format/FormatBar.tsx';
import { Inspector } from './panels/inspector/index.tsx';
import { usePublishPresence } from './presence/usePresence.ts';
import { ActiveTextEditorProvider } from './text/active-editor.tsx';
import { ShortcutsDialog } from './ui/ShortcutsDialog.tsx';
import { SlideStrip } from './panels/SlideStrip.tsx';
import { Toolbar } from './Toolbar.tsx';
import { createUIStore } from './ui-state.ts';
import './editor.css';

/**
 * The editor, as an embeddable component.
 *
 * It takes a `DeckStore` and nothing else: no knowledge of where the document
 * lives, whether it is collaborative, or how it is persisted. Every panel is an
 * overridable slot, so a host can drop the sidebar or supply its own chrome
 * without forking the canvas.
 */
export interface DeckEditorProps {
  store: DeckStore;
  /** Slide to open on. Defaults to the first slide in the document. */
  initialSlideId?: string;
  /**
   * Who this client is, for presence. The editor does not invent an identity:
   * the host owns it, because the host is what will have accounts. Omitted, the
   * editor still runs — it simply publishes nothing about itself.
   */
  user?: PeerUser | null;
  elementViews?: ElementViewRegistry;
  /** Chrome rendered above the canvas. Defaults to the built-in toolbar. */
  toolbar?: ReactNode;
  /** Left and right panels. Pass `null` to drop one entirely. */
  slidePanel?: ReactNode;
  inspectorPanel?: ReactNode;
  canvas?: Omit<CanvasProps, 'elementViews'>;
  className?: string;
}

export function DeckEditor({
  store,
  initialSlideId,
  user = null,
  elementViews,
  toolbar,
  slidePanel,
  inspectorPanel,
  canvas,
  className,
}: DeckEditorProps) {
  const ui = useMemo(() => createUIStore({ currentSlideId: initialSlideId ?? null }), [initialSlideId]);
  const context = useMemo(() => ({ store, ui }), [store, ui]);

  // The canvas draws the deck, so it needs the deck's stylesheet — the same one
  // the presentation engine mounts. Without it elements have no positioning at
  // all and the canvas silently degrades to document flow.
  useEffect(() => {
    mountDeckStyles();
  }, []);

  return (
    <EditorProvider value={context}>
      <ActiveTextEditorProvider>
        {/* Tooltips are how most of the chrome is labelled at all, so the delay
            is short: a first-time user should not have to hover deliberately. */}
        <Tooltip.Provider delayDuration={350} skipDelayDuration={200}>
          <div className={`os-editor${className ? ` ${className}` : ''}`}>
            <SlideBootstrap />
            <EditorHotkeys />
            <PresencePublisher user={user} />
            {toolbar === undefined ? (
              <>
                <Toolbar />
                {/* The formatting bar belongs to the default toolbar: a host
                    that replaces one is replacing both. */}
                <FormatBar />
                <ShortcutsDialog />
              </>
            ) : (
              toolbar
            )}
            <EditorBody
              elementViews={elementViews}
              canvas={canvas}
              slidePanel={slidePanel}
              inspectorPanel={inspectorPanel}
            />
          </div>
        </Tooltip.Provider>
      </ActiveTextEditorProvider>
    </EditorProvider>
  );
}

function EditorBody({
  elementViews,
  canvas,
  slidePanel,
  inspectorPanel,
}: Pick<DeckEditorProps, 'elementViews' | 'canvas' | 'slidePanel' | 'inspectorPanel'>) {
  const panels = useUI((s) => s.panels);
  const chrome = canvas?.chrome ?? true;

  return (
    <div className="os-editor__body">
      {chrome && panels.slides && (slidePanel === undefined ? <SlideStrip /> : slidePanel)}

      <CanvasContextMenu>
        <div className="os-editor__canvas">
          <Canvas elementViews={elementViews} {...canvas} />
        </div>
      </CanvasContextMenu>

      {chrome && panels.inspector && (inspectorPanel === undefined ? <Inspector /> : inspectorPanel)}
    </div>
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

/**
 * Announces this client to its peers. A component rather than a call inside
 * `DeckEditor` so that publishing re-runs on selection changes without
 * re-rendering the whole editor.
 */
function PresencePublisher({ user }: { user: PeerUser | null }) {
  usePublishPresence(user);
  return null;
}

function EditorHotkeys() {
  const context = useCommandContext();
  const editing = useUI((s) => s.editingElementId);
  // While a text box is focused it owns the keyboard, including undo.
  useHotkeys(context, editing === null);
  return null;
}
