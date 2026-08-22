import { useEffect } from 'react';
import type { UIStore } from './ui-state.ts';
import { MAX_ZOOM, MIN_ZOOM } from './zoom.ts';

/**
 * Moving around a slide that is bigger than the window.
 *
 * The toolbar has offered 200% since the beginning and the viewport clipped
 * everything past "fit", so zooming in — the thing you do to place something
 * precisely — hid the half of the slide you were working on. The viewport
 * scrolls now, and this adds the two gestures that make scrolling feel like a
 * canvas rather than a document:
 *
 * - **⌘/Ctrl + wheel** zooms about the pointer, so the thing under the cursor
 *   stays under the cursor. Trackpad pinch arrives as exactly this event.
 * - **Space-drag**, and the middle button, pan. Space because both hands are
 *   already on the keyboard, the middle button because the mouse is already
 *   under one of them.
 *
 * Bound imperatively rather than through React's props because the wheel
 * listener has to be non-passive to be allowed to prevent the browser's own
 * zoom, and React gives no way to say so.
 */
export function useCanvasNavigation(viewport: HTMLElement | null, ui: UIStore): void {
  useEffect(() => {
    if (!viewport) return;

    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();

      const { zoom, setZoom } = ui.getState();
      // A wheel notch is ~100 units and a trackpad pinch far less; the exponent
      // makes both feel proportional rather than one of them useless.
      const next = clamp(zoom * Math.exp(-event.deltaY / 300));
      if (next === zoom) return;

      /*
       * Keep the point under the pointer where it is. Without this the slide
       * slides out from under the cursor and zooming becomes an aiming
       * exercise: the content grows about the scroll origin, not about you.
       */
      const rect = viewport.getBoundingClientRect();
      const offsetX = event.clientX - rect.left;
      const offsetY = event.clientY - rect.top;
      const contentX = viewport.scrollLeft + offsetX;
      const contentY = viewport.scrollTop + offsetY;
      const factor = next / zoom;

      setZoom(next);
      requestAnimationFrame(() => {
        viewport.scrollLeft = contentX * factor - offsetX;
        viewport.scrollTop = contentY * factor - offsetY;
      });
    };

    let panning: { x: number; y: number } | null = null;
    let spaceHeld = false;

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.code !== 'Space' || spaceHeld) return;
      const target = event.target;
      // Space is a character before it is a gesture.
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea'))) {
        return;
      }
      spaceHeld = true;
      viewport.classList.add('is-pannable');
      event.preventDefault();
    };

    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.code !== 'Space') return;
      spaceHeld = false;
      viewport.classList.remove('is-pannable');
    };

    const onPointerDown = (event: PointerEvent): void => {
      if (!spaceHeld && event.button !== 1) return;
      panning = { x: event.clientX, y: event.clientY };
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('is-panning');
      event.preventDefault();
      event.stopPropagation();
    };

    const onPointerMove = (event: PointerEvent): void => {
      if (!panning) return;
      viewport.scrollLeft -= event.clientX - panning.x;
      viewport.scrollTop -= event.clientY - panning.y;
      panning = { x: event.clientX, y: event.clientY };
    };

    const endPan = (event: PointerEvent): void => {
      if (!panning) return;
      panning = null;
      viewport.releasePointerCapture(event.pointerId);
      viewport.classList.remove('is-panning');
    };

    // The window loses the key-up when focus leaves mid-gesture, and a canvas
    // stuck in pan mode looks broken.
    const onBlur = (): void => {
      spaceHeld = false;
      panning = null;
      viewport.classList.remove('is-pannable', 'is-panning');
    };

    viewport.addEventListener('wheel', onWheel, { passive: false });
    viewport.addEventListener('pointerdown', onPointerDown, true);
    viewport.addEventListener('pointermove', onPointerMove);
    viewport.addEventListener('pointerup', endPan);
    viewport.addEventListener('pointercancel', endPan);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      viewport.removeEventListener('wheel', onWheel);
      viewport.removeEventListener('pointerdown', onPointerDown, true);
      viewport.removeEventListener('pointermove', onPointerMove);
      viewport.removeEventListener('pointerup', endPan);
      viewport.removeEventListener('pointercancel', endPan);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      viewport.classList.remove('is-pannable', 'is-panning');
    };
  }, [viewport, ui]);
}

function clamp(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}
