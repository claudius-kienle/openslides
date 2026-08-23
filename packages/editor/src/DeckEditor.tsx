import type { DeckStore, ImageUploader, PeerUser } from '@openslides/core';
import { ensureMathStyles, mountDeckStyles, mountThemeStyles } from '@openslides/render';
import * as Tooltip from '@radix-ui/react-tooltip';
import { useEffect, useMemo, type ReactNode } from 'react';
import { Canvas, type CanvasProps } from './Canvas.tsx';
import { CanvasContextMenu } from './ContextMenu.tsx';
import { EditorProvider, useCommandContext, useDeck, useEditor, useUI } from './context.tsx';
import type { ElementViewRegistry } from './elements/index.tsx';
import { useClipboardEvents } from './clipboard.ts';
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
  /**
   * Show the document but refuse every change to it — someone with view access
   * to a shared deck.
   *
   * The server enforces this too, and has to: it is the half a determined
   * viewer cannot get around. This half exists so that a viewer is never handed
   * an interface that appears to work and quietly loses what they type.
   */
  readOnly?: boolean;
  /**
   * Open this deck in a presentation, starting at the slide named. Supplied by
   * the host because presenting is navigation, which the editor does not do;
   * omitted, there is simply no Present command — see `EditorHost`.
   */
  onPresent?(slideId: string): void;
  /**
   * Where an image goes when somebody drops one on a slide. The editor has no
   * business knowing about storage or accounts, so it asks — see `ImageUploader`.
   */
  uploadImage?: ImageUploader;
  /**
   * Which slide is open. The host needs it to present the slide somebody is
   * looking at rather than the first one — the current slide is interface
   * state, so it lives in the editor's own store and is announced rather than
   * read from outside.
   */
  onCurrentSlideChange?(slideId: string): void;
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
  readOnly = false,
  onPresent,
  uploadImage,
  onCurrentSlideChange,
  elementViews,
  toolbar,
  slidePanel,
  inspectorPanel,
  canvas,
  className,
}: DeckEditorProps) {
  const ui = useMemo(() => createUIStore({ currentSlideId: initialSlideId ?? null }), [initialSlideId]);
  const host = useMemo(() => ({ present: onPresent, uploadImage }), [onPresent, uploadImage]);
  const context = useMemo(() => ({ store, ui, readOnly, host }), [store, ui, readOnly, host]);

  // The canvas draws the deck, so it needs the deck's stylesheet — the same one
  // the presentation engine mounts. Without it elements have no positioning at
  // all and the canvas silently degrades to document flow.
  useEffect(() => {
    mountDeckStyles();
    // Unconditionally, unlike the presentation engine, which loads KaTeX's
    // faces only for a deck that already has formulas. Here somebody may type
    // one at any moment, and re-checking the document on every keystroke costs
    // more than the one lazy chunk it would occasionally save. Failing to load
    // is not worth interrupting the editor for: `math.ts` falls back to showing
    // the LaTeX source.
    void ensureMathStyles();
  }, []);

  return (
    <EditorProvider value={context}>
      <ActiveTextEditorProvider>
        {/* Tooltips are how most of the chrome is labelled at all, so the delay
            is short: a first-time user should not have to hover deliberately. */}
        <Tooltip.Provider delayDuration={350} skipDelayDuration={200}>
          <div className={`os-editor${className ? ` ${className}` : ''}`}>
            <SlideBootstrap />
            <ThemeStyles />
            <CurrentSlideReporter onChange={onCurrentSlideChange} />
            <EditorHotkeys />
            <PresencePublisher user={user} />
            {toolbar === undefined ? (
              <>
                <Toolbar />
                {/* The formatting bar belongs to the default toolbar: a host
                    that replaces one is replacing both. It is also the one
                    piece of chrome with nothing to offer a reader. */}
                {!readOnly && <FormatBar />}
                <ShortcutsDialog />
              </>
            ) : (
              toolbar
            )}
            <EditorBody
              elementViews={elementViews}
              canvas={canvas}
              slidePanel={slidePanel}
              /* Every field in the inspector writes; there is nothing in it a
                 reader can use, so it is not rendered rather than rendered
                 forty times disabled. */
              inspectorPanel={readOnly ? null : inspectorPanel}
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
/**
 * The deck's own stylesheet, kept in step with the document.
 *
 * Mounted from a component of its own rather than from `DeckEditor`, which
 * would have to subscribe to the whole document to see a theme change and would
 * then re-render the entire editor on every keystroke anybody types. This one
 * renders nothing, so re-rendering it costs nothing.
 *
 * The thumbnails are in the same document and are styled by it too.
 */
function ThemeStyles() {
  const themeCss = useDeck().meta.themeCss;
  useEffect(() => {
    mountThemeStyles(themeCss);
  }, [themeCss]);
  return null;
}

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

/** Tells the host which slide is open, when that changes and once at the start. */
function CurrentSlideReporter({ onChange }: { onChange?: (slideId: string) => void }) {
  const currentSlideId = useUI((s) => s.currentSlideId);

  useEffect(() => {
    if (currentSlideId) onChange?.(currentSlideId);
  }, [currentSlideId, onChange]);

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
  // While a text box is focused it owns the keyboard, including undo — and its
  // clipboard, which is ProseMirror's business, not the canvas's.
  useHotkeys(context, editing === null);
  useClipboardEvents(context, editing === null);
  return null;
}
