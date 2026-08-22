import { newId, type Element, type Slide } from '@openslides/schema';
import type { DeckOp } from './ops.ts';

/**
 * Grouping, as a flat `groupId` shared by the members.
 *
 * Nothing else in the system knows groups exist: geometry still sees a list of
 * elements, z-order is still array order, and the render plan is unchanged. All
 * a group does is widen a selection and fan a transform out over its members —
 * which is the whole of what users mean by it, at a fraction of the cost of a
 * tree.
 */

/** Widens a selection so that picking one member picks the whole group. */
export function expandSelection(slide: Slide, elementIds: readonly string[]): string[] {
  const groupIds = new Set(
    slide.elements.filter((el) => elementIds.includes(el.id) && el.groupId).map((el) => el.groupId),
  );
  if (groupIds.size === 0) return [...elementIds];

  const expanded = new Set(elementIds);
  for (const element of slide.elements) {
    if (element.groupId && groupIds.has(element.groupId)) expanded.add(element.id);
  }
  // Keep document order, so downstream index arithmetic stays predictable.
  return slide.elements.filter((el) => expanded.has(el.id)).map((el) => el.id);
}

export function groupMembers(slide: Slide, groupId: string): Element[] {
  return slide.elements.filter((el) => el.groupId === groupId);
}

export function canGroup(slide: Slide, elementIds: readonly string[]): boolean {
  return expandSelection(slide, elementIds).length > 1;
}

export function canUngroup(slide: Slide, elementIds: readonly string[]): boolean {
  return slide.elements.some((el) => elementIds.includes(el.id) && el.groupId);
}

/**
 * Groups a selection, absorbing any groups it already touches — selecting a
 * grouped pair plus a loose element and hitting group makes one group of three,
 * which is what every other editor does.
 */
export function groupOps(slide: Slide, elementIds: readonly string[]): DeckOp[] {
  const members = expandSelection(slide, elementIds);
  if (members.length < 2) return [];

  const groupId = newId('grp');
  return members.map((elementId) => ({
    kind: 'element.patch',
    slideId: slide.id,
    elementId,
    patch: { groupId },
  }));
}

export function ungroupOps(slide: Slide, elementIds: readonly string[]): DeckOp[] {
  return expandSelection(slide, elementIds)
    .filter((id) => slide.elements.find((el) => el.id === id)?.groupId)
    .map((elementId) => ({
      kind: 'element.patch',
      slideId: slide.id,
      elementId,
      // `undefined` deletes the key — see `patchElement` in the Yjs store and
      // `mergeElement` in ops.ts, which agree on that.
      patch: { groupId: undefined },
    }));
}
