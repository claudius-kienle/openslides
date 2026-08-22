import type { DeckOp } from '@openslides/core';
import type { SnapGuides } from '@openslides/core';
import type { Element as DeckElement } from '@openslides/schema';
import { useCallback, useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import Moveable from 'react-moveable';

/**
 * Direct manipulation — drag, resize, rotate, snap — for the current selection.
 *
 * react-moveable is confined to this file. It never sees the document, and the
 * document never sees it: gestures come out the other side as `DeckOp[]` in
 * logical pixels. Replacing the library means rewriting this component against
 * the same props, and nothing else changes.
 *
 * Elements are drawn from their model coordinates (`left`/`top`/`rotate`), never
 * from a CSS transform moveable wrote — the model is the only source of truth,
 * which is also what makes remote collaborators see a gesture as it happens.
 */

export interface TransformController {
  /** True when a pointer landed on a transform handle rather than the canvas. */
  isHandle(target: EventTarget | null): boolean;
  /** Re-read the DOM after the selection or the document moved. */
  refresh(): void;
  /**
   * Start a drag from a pointer event the marquee layer consumed.
   *
   * Selection and transformation both begin with the same mousedown, and
   * whichever layer sees it first swallows it. When the marquee layer is the one
   * that selected an element, it hands the gesture over here so the element
   * starts moving in that same drag rather than needing a second one.
   */
  beginDragFrom(event: MouseEvent | TouchEvent): void;
}

export interface TransformLayerProps {
  slideId: string;
  /** DOM nodes of the current selection, in selection order. */
  targets: HTMLElement[];
  /** The same elements, from the document. */
  elements: DeckElement[];
  /** Canvas scale, so handle chrome stays a constant on-screen size. */
  zoom: number;
  guides: SnapGuides;
  /** Other elements' nodes, used for edge-to-edge snapping. */
  guidelineTargets: HTMLElement[];
  disabled?: boolean;
  onChange(ops: DeckOp[], coalesceKey: string): void;
  controllerRef?: Ref<TransformController>;
}

interface Geometry {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
}

export function TransformLayer({
  slideId,
  targets,
  elements,
  zoom,
  guides,
  guidelineTargets,
  disabled = false,
  onChange,
  controllerRef,
}: TransformLayerProps) {
  const moveableRef = useRef<Moveable>(null);
  const startRef = useRef(new Map<string, Geometry>());
  const gestureRef = useRef<{ key: string; active: boolean }>({ key: '', active: false });
  const gestureCount = useRef(0);

  /** One gesture is one undo step: the key is fixed when the gesture starts. */
  const beginGesture = useCallback(
    (kind: string) => {
      gestureCount.current += 1;
      gestureRef.current = { key: `${kind}:${gestureCount.current}`, active: true };
      startRef.current = new Map(
        elements.map((el) => [el.id, { x: el.x, y: el.y, w: el.w, h: el.h, rotation: el.rotation }]),
      );
    },
    [elements],
  );

  const endGesture = useCallback(() => {
    gestureRef.current.active = false;
  }, []);

  const emit = useCallback(
    (ops: DeckOp[]) => {
      if (ops.length > 0) onChange(ops, gestureRef.current.key);
    },
    [onChange],
  );

  const idOf = (target: HTMLElement | SVGElement): string | undefined =>
    (target as HTMLElement).dataset?.elId;

  const patch = (elementId: string, patchValue: Partial<Geometry>): DeckOp => ({
    kind: 'element.patch',
    slideId,
    elementId,
    patch: patchValue,
  });

  /**
   * moveable reports cumulative deltas from the start of the gesture, in the
   * parent's (unrotated, unscaled) coordinate space — which is exactly the
   * space the document stores. No conversion, and no dividing by `zoom`: the
   * canvas transform is on an ancestor, so moveable has already accounted for it.
   */
  const dragOp = (target: HTMLElement | SVGElement, beforeTranslate: number[]): DeckOp | null => {
    const id = idOf(target);
    const start = id ? startRef.current.get(id) : undefined;
    if (!id || !start) return null;
    return patch(id, { x: start.x + (beforeTranslate[0] ?? 0), y: start.y + (beforeTranslate[1] ?? 0) });
  };

  const resizeOp = (
    target: HTMLElement | SVGElement,
    width: number,
    height: number,
    beforeTranslate: number[],
  ): DeckOp | null => {
    const id = idOf(target);
    const start = id ? startRef.current.get(id) : undefined;
    if (!id || !start) return null;
    return patch(id, {
      w: Math.max(1, width),
      h: Math.max(1, height),
      x: start.x + (beforeTranslate[0] ?? 0),
      y: start.y + (beforeTranslate[1] ?? 0),
    });
  };

  const rotateOp = (
    target: HTMLElement | SVGElement,
    rotation: number,
    beforeTranslate: number[],
  ): DeckOp | null => {
    const id = idOf(target);
    const start = id ? startRef.current.get(id) : undefined;
    if (!id || !start) return null;
    return patch(id, {
      rotation: Math.round(rotation * 100) / 100,
      x: start.x + (beforeTranslate[0] ?? 0),
      y: start.y + (beforeTranslate[1] ?? 0),
    });
  };

  useImperativeHandle(
    controllerRef,
    () => ({
      isHandle: (target) =>
        target instanceof HTMLElement || target instanceof SVGElement
          ? Boolean(moveableRef.current?.isMoveableElement(target as HTMLElement))
          : false,
      refresh: () => moveableRef.current?.updateRect(),
      beginDragFrom: (event) => {
        // The target list is set from React state, so it may still be a render
        // behind the selection that just happened.
        void moveableRef.current?.waitToChangeTarget().then(() => {
          moveableRef.current?.dragStart(event);
        });
      },
    }),
    [],
  );

  // Keep the control box on the elements after a document change — but never
  // mid-gesture, where re-reading the DOM would fight the pointer.
  useEffect(() => {
    if (!gestureRef.current.active) moveableRef.current?.updateRect();
  }, [elements, targets, zoom]);

  const locked = elements.some((el) => el.locked);
  // A one-element array puts moveable in group mode, where dragging needs an
  // overlay element it only renders for real groups. Hand it the bare element.
  const target = disabled || locked ? [] : targets.length === 1 ? targets[0]! : targets;

  return (
    <Moveable
      ref={moveableRef}
      target={target}
      origin={false}
      draggable
      resizable
      rotatable
      keepRatio={false}
      throttleDrag={0}
      throttleResize={0}
      throttleRotate={0}
      snappable
      snapThreshold={6}
      snapDirections={{ top: true, left: true, bottom: true, right: true, center: true, middle: true }}
      elementSnapDirections={{ top: true, left: true, bottom: true, right: true, center: true, middle: true }}
      verticalGuidelines={guides.vertical}
      horizontalGuidelines={guides.horizontal}
      elementGuidelines={guidelineTargets}
      // Handles are drawn in screen pixels; compensating by the canvas scale
      // keeps them the same physical size at every zoom level.
      zoom={1 / Math.max(zoom, 0.05)}
      onDragStart={() => beginGesture('drag')}
      onDrag={(e) => emit([dragOp(e.target, e.beforeTranslate)].filter(isOp))}
      onDragEnd={endGesture}
      onDragGroupStart={() => beginGesture('drag')}
      onDragGroup={(e) => emit(e.events.map((ev) => dragOp(ev.target, ev.beforeTranslate)).filter(isOp))}
      onDragGroupEnd={endGesture}
      onResizeStart={() => beginGesture('resize')}
      onResize={(e) => emit([resizeOp(e.target, e.width, e.height, e.drag.beforeTranslate)].filter(isOp))}
      onResizeEnd={endGesture}
      onResizeGroupStart={() => beginGesture('resize')}
      onResizeGroup={(e) =>
        emit(e.events.map((ev) => resizeOp(ev.target, ev.width, ev.height, ev.drag.beforeTranslate)).filter(isOp))
      }
      onResizeGroupEnd={endGesture}
      onRotateStart={() => beginGesture('rotate')}
      onRotate={(e) => emit([rotateOp(e.target, e.rotation, e.drag.beforeTranslate)].filter(isOp))}
      onRotateEnd={endGesture}
      onRotateGroupStart={() => beginGesture('rotate')}
      onRotateGroup={(e) =>
        emit(e.events.map((ev) => rotateOp(ev.target, ev.rotation, ev.drag.beforeTranslate)).filter(isOp))
      }
      onRotateGroupEnd={endGesture}
    />
  );
}

function isOp(op: DeckOp | null): op is DeckOp {
  return op !== null;
}
