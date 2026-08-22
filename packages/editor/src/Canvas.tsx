import { expandSelection, snapGuides } from '@openslides/core';
import type { DeckOp } from '@openslides/core';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useCanvasNavigation } from './canvas-navigation.ts';
import { insertElement } from './commands.ts';
import { useImageInsertion } from './images.ts';
import { useDeck, useCurrentSlide, useEditor, useCommandContext, useUI } from './context.tsx';
import { defaultElementViews, type ElementViewRegistry } from './elements/index.tsx';
import { EmptySlideHint } from './EmptySlideHint.tsx';
import { MarqueeLayer } from './MarqueeLayer.tsx';
import { RemoteCursors } from './presence/RemoteCursors.tsx';
import { RemoteSelections } from './presence/RemoteSelections.tsx';
import { usePublishCursor } from './presence/useCursorPublisher.ts';
import { StageView } from './StageView.tsx';
import { TransformLayer, type TransformController } from './TransformLayer.tsx';

/**
 * The editing surface.
 *
 * A fixed 1280×720 logical stage with exactly one CSS `scale()` on top — the
 * same single transform reveal.js applies in present mode. Because both
 * renderers place elements from the same plan into the same logical space,
 * WYSIWYG holds by construction rather than by calibration.
 */
export interface CanvasProps {
  elementViews?: ElementViewRegistry;
  /** Hide selection chrome — used by the parity screenshot. */
  chrome?: boolean;
  padding?: number;
}

/** Scoped to the canvas so the sidebar's thumbnails are never selectable. */
const SELECTABLE_TARGETS = ['.os-canvas .os-stage--edit .os-el'];

export function Canvas({ elementViews = defaultElementViews, chrome = true, padding = 24 }: CanvasProps) {
  const { store, ui, readOnly } = useEditor();
  const deck = useDeck();
  const slide = useCurrentSlide();

  const selection = useUI((s) => s.selection);
  const zoom = useUI((s) => s.zoom);
  const zoomMode = useUI((s) => s.zoomMode);
  const editingElementId = useUI((s) => s.editingElementId);

  // A state ref, not a plain one: the marquee layer needs the node as a prop,
  // so its arrival has to trigger a render.
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  // The frame is the stage's screen rectangle, and so the origin every peer's
  // pointer is expressed relative to.
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const nodesRef = useRef(new Map<string, HTMLElement>());
  const [controller, setController] = useState<TransformController | null>(null);
  const [nodeVersion, setNodeVersion] = useState(0);

  // Zoom to fit, and stay fitted as the window changes — unless the user has
  // taken manual control of the zoom.
  useLayoutEffect(() => {
    if (!viewport || zoomMode !== 'fit') return;

    const fit = (): void => {
      const available = viewport.getBoundingClientRect();
      const next = Math.min(
        (available.width - padding * 2) / deck.meta.width,
        (available.height - padding * 2) / deck.meta.height,
      );
      if (next > 0 && Number.isFinite(next)) ui.getState().setZoom(next, 'fit');
    };

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [deck.meta.width, deck.meta.height, padding, ui, viewport, zoomMode]);

  const selectedElements = useMemo(
    () => (slide ? slide.elements.filter((el) => selection.includes(el.id)) : []),
    [slide, selection],
  );

  const guides = useMemo(
    () => (slide ? snapGuides(slide, deck.meta, selection) : { vertical: [], horizontal: [] }),
    [slide, deck.meta, selection],
  );

  // `nodeVersion` re-reads the ref map after elements mount or unmount.
  const targets = useMemo(
    () => selection.map((id) => nodesRef.current.get(id)).filter((n): n is HTMLElement => Boolean(n)),
    [selection, nodeVersion],
  );

  const guidelineTargets = useMemo(
    () =>
      [...nodesRef.current.entries()]
        .filter(([id]) => !selection.includes(id))
        .map(([, node]) => node),
    [selection, nodeVersion],
  );

  /**
   * Ref callbacks, memoised per element id and never discarded.
   *
   * Both halves matter. An inline `ref={(node) => …}` is a new function every
   * render, so React detaches and re-attaches every ref each time; and since
   * attaching bumps `nodeVersion`, that is an infinite render loop rather than a
   * performance nuisance. Dropping a callback when its node detaches recreates
   * the same loop one step later, so the map keeps them for the canvas's life.
   */
  const refCallbacks = useRef(new Map<string, (node: HTMLElement | null) => void>());
  const nodeRef = useCallback((id: string) => {
    const existing = refCallbacks.current.get(id);
    if (existing) return existing;

    const callback = (node: HTMLElement | null): void => {
      if ((nodesRef.current.get(id) ?? null) === node) return;
      if (node) nodesRef.current.set(id, node);
      else nodesRef.current.delete(id);
      setNodeVersion((version) => version + 1);
    };
    refCallbacks.current.set(id, callback);
    return callback;
  }, []);

  usePublishCursor(chrome ? frame : null, zoom);
  useCanvasNavigation(chrome ? viewport : null, ui);

  const applyOps = useCallback(
    (ops: DeckOp[], coalesceKey: string) => store.apply(ops, { coalesceKey }),
    [store],
  );

  // Picking one member of a group picks the whole group; the transform layer
  // then fans the gesture out over every member.
  const onSelect = useCallback(
    (ids: string[]) => ui.getState().setSelection(slide ? expandSelection(slide, ids) : ids),
    [slide, ui],
  );

  // Double-click enters text editing. Moveable and the marquee are switched off
  // for the duration (see `disabled` below), because contenteditable and drag
  // handles otherwise fight over every pointer event.
  const onElementDoubleClick = useCallback(
    (elementId: string) => {
      const element = slide?.elements.find((el) => el.id === elementId);
      if (readOnly || !element || element.locked || element.type !== 'text') return;
      ui.getState().setSelection([elementId]);
      ui.getState().setEditingElement(elementId);
    },
    [slide, ui, readOnly],
  );

  /**
   * Double-clicking empty slide is how a text box is made in every editor that
   * has one, and it is the only insertion that says *where*: the box lands
   * under the pointer rather than in the middle of the slide, already open for
   * typing.
   */
  const commandContext = useCommandContext();
  const onStageDoubleClick = useCallback(
    (event: ReactMouseEvent) => {
      if (readOnly || event.target !== event.currentTarget || zoom <= 0) return;
      const rect = event.currentTarget.getBoundingClientRect();
      insertElement(commandContext, 'text', {}, {
        at: { x: (event.clientX - rect.left) / zoom, y: (event.clientY - rect.top) / zoom },
      });
    },
    [commandContext, readOnly, zoom],
  );

  /**
   * Dropping a picture onto a slide puts it where it was dropped.
   *
   * `dragover` has to be prevented for the drop to happen at all — without it
   * the browser navigates away to the file, which loses the deck and looks like
   * a crash.
   */
  const images = useImageInsertion();
  const onDragOver = useCallback(
    (event: React.DragEvent) => {
      if (!images.supported || !event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    },
    [images.supported],
  );

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      const files = [...(event.dataTransfer.files ?? [])];
      if (!images.supported || files.length === 0 || zoom <= 0) return;
      event.preventDefault();

      const stage = event.currentTarget.querySelector('.os-stage');
      const rect = (stage ?? event.currentTarget).getBoundingClientRect();
      void images.insertFiles(files, {
        x: (event.clientX - rect.left) / zoom,
        y: (event.clientY - rect.top) / zoom,
      });
    },
    [images, zoom],
  );

  // A click that reaches the stage itself hit nothing: clear the selection.
  const onStagePointerDown = useCallback(
    (event: ReactPointerEvent) => {
      if (event.target === event.currentTarget) ui.getState().clearSelection();
    },
    [ui],
  );

  useEffect(() => {
    if (slide && !slide.elements.some((el) => selection.includes(el.id)) && selection.length > 0) {
      ui.getState().clearSelection();
    }
  }, [slide, selection, ui]);

  if (!slide) return <div className="os-canvas os-canvas--empty">No slides</div>;

  return (
    <div className="os-canvas" ref={setViewport} onDragOver={onDragOver} onDrop={onDrop}>
      <div className="os-canvas__frame" ref={setFrame}>
        <StageView
          deck={deck}
          slide={slide}
          scale={zoom}
          elementViews={elementViews}
          selection={selection}
          editingElementId={editingElementId}
          registerNode={nodeRef}
          onStagePointerDown={onStagePointerDown}
          onStageDoubleClick={chrome ? onStageDoubleClick : undefined}
          onElementDoubleClick={chrome ? onElementDoubleClick : undefined}
        />
        {chrome && (
          <>
            {slide.elements.length === 0 && !readOnly && <EmptySlideHint />}
            <RemoteSelections scale={zoom} />
            <RemoteCursors scale={zoom} />
          </>
        )}
      </div>

      {chrome && (
        <>
          <TransformLayer
            slideId={slide.id}
            targets={targets}
            elements={selectedElements}
            zoom={zoom}
            guides={guides}
            guidelineTargets={guidelineTargets}
            /* A reader may still select an element — that is how you read a
               deck with someone — but the handles that would move it are gone. */
            disabled={editingElementId !== null || readOnly}
            onChange={applyOps}
            controllerRef={setController}
          />
          <MarqueeLayer
            container={viewport}
            selectableTargets={SELECTABLE_TARGETS}
            selection={selection}
            transform={controller}
            onSelect={onSelect}
            disabled={editingElementId !== null}
          />
        </>
      )}
    </div>
  );
}
