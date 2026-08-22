import { useRef } from 'react';
import Selecto from 'react-selecto';
import type { TransformController } from './TransformLayer.tsx';

/**
 * Marquee and click selection.
 *
 * react-selecto is confined to this file, and reports selection as element ids —
 * never DOM nodes or library events. Its one piece of necessary coupling is to
 * the transform layer: a pointer landing on a resize handle must not start a
 * marquee. That is expressed through our own `TransformController` interface, so
 * neither library knows about the other.
 */
export interface MarqueeLayerProps {
  /** The element the marquee is drawn in. */
  container: HTMLElement | null;
  /**
   * CSS selector for selectable elements. Selecto matches globally, so this has
   * to be scoped to the canvas — slide thumbnails render the same markup, and an
   * unscoped selector would happily marquee-select elements inside them.
   */
  selectableTargets: string[];
  /** Current selection, so a drag starting on a selected element is left alone. */
  selection: string[];
  transform: TransformController | null;
  onSelect(ids: string[]): void;
  disabled?: boolean;
}

export function MarqueeLayer({
  container,
  selectableTargets,
  selection,
  transform,
  onSelect,
  disabled,
}: MarqueeLayerProps) {
  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  if (!container || disabled) return null;

  return (
    <Selecto
      container={container}
      dragContainer={container}
      selectableTargets={selectableTargets}
      selectByClick
      selectFromInside={false}
      hitRate={0}
      toggleContinueSelect="shift"
      onDragStart={(e) => {
        const target = e.inputEvent.target as HTMLElement | null;
        // Let the transform layer own its handles …
        if (transform?.isHandle(target)) {
          e.stop();
          return;
        }
        // … and let it own drags that start on something already selected,
        // otherwise the marquee would clear the selection mid-drag.
        const element = target?.closest?.('[data-el-id]') as HTMLElement | null;
        const id = element?.dataset.elId;
        if (id && selectionRef.current.includes(id)) e.stop();
      }}
      onSelectEnd={(e) => {
        const ids = e.selected
          .map((node) => (node as HTMLElement).dataset.elId)
          .filter((id): id is string => Boolean(id));
        onSelect(ids);

        // The mousedown that made this selection is the same one the user
        // expects to move the element, so hand it to the transform layer
        // instead of making them press again.
        if (e.isDragStart) {
          e.inputEvent.preventDefault();
          transform?.beginDragFrom(e.inputEvent as MouseEvent | TouchEvent);
        }
      }}
    />
  );
}
