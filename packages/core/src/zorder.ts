import type { Slide } from '@openslides/schema';
import type { DeckOp } from './ops.ts';

/**
 * Z-order is array order: the last element in `slide.elements` paints on top.
 * These helpers turn an intent ("bring to front") into reorder ops, so callers
 * never do index arithmetic themselves.
 */

export type ZMove = 'front' | 'back' | 'forward' | 'backward';

export function reorderOps(slide: Slide, elementIds: readonly string[], move: ZMove): DeckOp[] {
  const current = slide.elements.map((el) => el.id);
  const selected = new Set(elementIds.filter((id) => current.includes(id)));
  if (selected.size === 0) return [];

  return opsToReach(slide.id, current, targetOrder(current, selected, move));
}

function targetOrder(current: readonly string[], selected: Set<string>, move: ZMove): string[] {
  if (move === 'front') {
    return [...current.filter((id) => !selected.has(id)), ...current.filter((id) => selected.has(id))];
  }
  if (move === 'back') {
    return [...current.filter((id) => selected.has(id)), ...current.filter((id) => !selected.has(id))];
  }

  // One step at a time, walking from the end the selection is moving towards so
  // that a run of selected elements shuffles as a block instead of collapsing.
  const next = current.slice();
  const step = move === 'forward' ? 1 : -1;
  const order =
    move === 'forward'
      ? [...next.keys()].reverse() // topmost first
      : [...next.keys()];

  for (const i of order) {
    const id = next[i];
    const neighbour = next[i + step];
    if (id === undefined || neighbour === undefined) continue;
    if (!selected.has(id) || selected.has(neighbour)) continue;
    next[i] = neighbour;
    next[i + step] = id;
  }
  return next;
}

/** Selection-sort the current order into the target, emitting one op per move. */
function opsToReach(slideId: string, current: readonly string[], target: readonly string[]): DeckOp[] {
  const sim = current.slice();
  const ops: DeckOp[] = [];

  for (let i = 0; i < target.length; i++) {
    const wanted = target[i];
    if (wanted === undefined || sim[i] === wanted) continue;
    const from = sim.indexOf(wanted);
    if (from < 0) continue;
    sim.splice(from, 1);
    sim.splice(i, 0, wanted);
    ops.push({ kind: 'element.reorder', slideId, from, to: i });
  }
  return ops;
}
