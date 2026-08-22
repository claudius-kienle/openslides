import type { ElementPatch } from '@openslides/core';
import { expandSelection } from '@openslides/core';
import type { Element, Slide, Style } from '@openslides/schema';
import { useCallback } from 'react';
import { useCurrentSlide, useEditor, useUI } from '../../context.tsx';

/**
 * Writes inspector edits to every selected element.
 *
 * Each field passes a `coalesceKey` naming itself, so dragging a number input
 * through fifty values is one undo step while switching to another field starts
 * a new one — the same grouping the canvas gestures use.
 */
export interface PatchApi {
  slide: Slide | undefined;
  elements: Element[];
  /** The first selected element, whose values the fields display. */
  primary: Element | undefined;
  patch(patch: ElementPatch, coalesceKey?: string): void;
  patchStyle(style: Style, coalesceKey?: string): void;
}

export function usePatch(): PatchApi {
  const { store } = useEditor();
  const slide = useCurrentSlide();
  const selection = useUI((s) => s.selection);

  const ids = slide ? expandSelection(slide, selection) : [];
  const elements = slide ? slide.elements.filter((el) => ids.includes(el.id)) : [];

  const patch = useCallback(
    (value: ElementPatch, coalesceKey?: string) => {
      if (!slide || elements.length === 0) return;
      store.apply(
        elements.map((element) => ({
          kind: 'element.patch' as const,
          slideId: slide.id,
          elementId: element.id,
          patch: value,
        })),
        coalesceKey ? { coalesceKey } : undefined,
      );
    },
    // `elements` is derived from the snapshot, which is reference-stable between
    // changes, so this is not recreated on every render.
    [store, slide, elements],
  );

  const patchStyle = useCallback(
    (style: Style, coalesceKey?: string) => patch({ style }, coalesceKey),
    [patch],
  );

  return { slide, elements, primary: elements[0], patch, patchStyle };
}
