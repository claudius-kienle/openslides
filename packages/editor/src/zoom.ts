/**
 * The zoom scale, defined once.
 *
 * The toolbar's buttons and the ⌘± shortcuts are the same action reached two
 * ways, so they step through the same presets — a keyboard that moved in
 * different increments from the buttons beside it would be a bug nobody
 * reports and everybody feels.
 */
export const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.5, 2] as const;

export const MIN_ZOOM = ZOOM_STEPS[0];
export const MAX_ZOOM = ZOOM_STEPS[ZOOM_STEPS.length - 1]!;

/** The next preset in `direction`, or the current zoom if there is none. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const sorted = direction > 0 ? ZOOM_STEPS : [...ZOOM_STEPS].reverse();
  return sorted.find((step) => (direction > 0 ? step > zoom + 0.01 : step < zoom - 0.01)) ?? zoom;
}
