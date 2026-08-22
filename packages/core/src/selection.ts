import type { Slide } from '@openslides/schema';
import { expandSelection } from './groups.ts';

/**
 * Walking a slide's elements from the keyboard.
 *
 * The canvas has been mouse-only: an element could be reached by clicking it and
 * no other way, which makes the editor unusable without a pointer and makes
 * "select the thing behind this thing" a game of chance. Tab is what every
 * other editor uses, and z-order — the order elements are drawn in — is the
 * order it walks, because that is the order the user sees.
 *
 * Locked elements are skipped: they cannot be moved, and a stop that does
 * nothing is worse than no stop. A group is one stop, since selecting any
 * member selects them all anyway.
 */
export function cycleSelection(
  slide: Slide,
  selection: readonly string[],
  direction: 1 | -1,
): string[] {
  const reachable = slide.elements.filter((el) => !el.locked);
  if (reachable.length === 0) return [];

  // Where the walk starts: the selection's last element in document order, so
  // Tab out of a group continues past the group rather than from inside it.
  let current = -1;
  for (let i = 0; i < reachable.length; i++) {
    if (selection.includes(reachable[i]!.id)) current = i;
  }
  const next =
    current === -1
      ? // Nothing selected: forwards begins at the bottom of the z-order,
        // backwards at the top — which is what the key looks like it does.
        direction === 1
        ? 0
        : reachable.length - 1
      : (current + direction + reachable.length) % reachable.length;

  return expandSelection(slide, [reachable[next]!.id]);
}
