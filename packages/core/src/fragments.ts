import type { FragmentEffect, Slide } from '@openslides/schema';
import type { DeckOp } from './ops.ts';

/**
 * Fragments — reveal's step-by-step reveal — viewed as an ordered list.
 *
 * The document stores a `{ index, effect }` per element, which is what reveal
 * consumes, but a person thinks in terms of "third thing to appear". These
 * helpers translate, and they renumber densely from zero so a panel never shows
 * gaps after a deletion.
 */

export interface FragmentStep {
  index: number;
  elementIds: string[];
}

/** Elements sharing an index appear together, which is a feature, not a clash. */
export function fragmentSteps(slide: Slide): FragmentStep[] {
  const byIndex = new Map<number, string[]>();

  for (const element of slide.elements) {
    if (!element.fragment) continue;
    const bucket = byIndex.get(element.fragment.index) ?? [];
    bucket.push(element.id);
    byIndex.set(element.fragment.index, bucket);
  }

  return [...byIndex.entries()]
    .sort(([a], [b]) => a - b)
    .map(([index, elementIds]) => ({ index, elementIds }));
}

export function fragmentCount(slide: Slide): number {
  return fragmentSteps(slide).length;
}

/**
 * Rewrites the whole ordering from a list of steps, renumbering from zero.
 * Reordering a panel is one call, and one undo step.
 */
export function setFragmentOrderOps(slide: Slide, steps: readonly FragmentStep[]): DeckOp[] {
  const ops: DeckOp[] = [];

  steps.forEach((step, index) => {
    for (const elementId of step.elementIds) {
      const element = slide.elements.find((el) => el.id === elementId);
      if (!element?.fragment || element.fragment.index === index) continue;
      ops.push({
        kind: 'element.patch',
        slideId: slide.id,
        elementId,
        patch: { fragment: { ...element.fragment, effect: element.fragment.effect, index } },
      });
    }
  });

  return ops;
}

/** Appends an element as a new final step. */
export function addFragmentOps(
  slide: Slide,
  elementIds: readonly string[],
  effect: FragmentEffect = 'fade-in',
): DeckOp[] {
  const next = fragmentSteps(slide).length;
  return elementIds
    .filter((id) => !slide.elements.find((el) => el.id === id)?.fragment)
    .map((elementId, offset) => ({
      kind: 'element.patch',
      slideId: slide.id,
      elementId,
      patch: { fragment: { index: next + offset, effect } },
    }));
}

export function removeFragmentOps(slide: Slide, elementIds: readonly string[]): DeckOp[] {
  const removals: DeckOp[] = slide.elements
    .filter((el) => elementIds.includes(el.id) && el.fragment)
    .map((el) => ({
      kind: 'element.patch' as const,
      slideId: slide.id,
      elementId: el.id,
      patch: { fragment: undefined },
    }));
  if (removals.length === 0) return [];

  // Renumber what is left, so the panel never shows a gap.
  const remaining = fragmentSteps(slide)
    .map((step) => ({ ...step, elementIds: step.elementIds.filter((id) => !elementIds.includes(id)) }))
    .filter((step) => step.elementIds.length > 0);

  return [...removals, ...setFragmentOrderOps(slide, remaining)];
}
