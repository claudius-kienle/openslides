import { ElementSchema, newId, type Element, type Slide } from '@openslides/schema';
import { z } from 'zod';
import { expandSelection } from './groups.ts';
import type { DeckOp } from './ops.ts';

/**
 * Copy and paste, as a document format rather than a DOM trick.
 *
 * The payload is validated on the way back in, because it arrives from the
 * system clipboard — another tab, another version of the app, or a person with a
 * text editor. Anything that does not parse is ignored rather than trusted.
 */

export const CLIPBOARD_MIME = 'application/x-openslides+json';

const ClipboardSchema = z.object({
  kind: z.literal('openslides/elements'),
  version: z.literal(1),
  elements: z.array(ElementSchema),
});
export type ClipboardPayload = z.infer<typeof ClipboardSchema>;

/** Copies whole groups, in document order, so z-order survives a round trip. */
export function serializeSelection(slide: Slide, elementIds: readonly string[]): string {
  const ids = expandSelection(slide, elementIds);
  const payload: ClipboardPayload = {
    kind: 'openslides/elements',
    version: 1,
    elements: slide.elements.filter((el) => ids.includes(el.id)),
  };
  return JSON.stringify(payload);
}

export function parseClipboard(text: string): Element[] | null {
  try {
    const parsed = ClipboardSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data.elements : null;
  } catch {
    return null;
  }
}

export interface PasteResult {
  ops: DeckOp[];
  /** Ids of the new elements, for selecting what was just pasted. */
  elementIds: string[];
}

/**
 * Pastes copies: every element gets a fresh id, and group membership is
 * remapped so the pasted copy is its own group rather than joining the original.
 */
export function pasteOps(
  slide: Slide,
  elements: readonly Element[],
  offset = { x: 20, y: 20 },
): PasteResult {
  const groupIds = new Map<string, string>();
  const ops: DeckOp[] = [];
  const elementIds: string[] = [];

  for (const source of elements) {
    const groupId = source.groupId
      ? (groupIds.get(source.groupId) ?? setAndGet(groupIds, source.groupId, newId('grp')))
      : undefined;

    const element = {
      ...source,
      id: newId('el'),
      x: source.x + offset.x,
      y: source.y + offset.y,
      ...(groupId ? { groupId } : { groupId: undefined }),
    } as Element;

    elementIds.push(element.id);
    ops.push({ kind: 'element.insert', slideId: slide.id, element });
  }

  return { ops, elementIds };
}

/** Duplicating is pasting what is already selected, one step off the original. */
export function duplicateOps(slide: Slide, elementIds: readonly string[]): PasteResult {
  const ids = expandSelection(slide, elementIds);
  return pasteOps(slide, slide.elements.filter((el) => ids.includes(el.id)));
}

function setAndGet(map: Map<string, string>, key: string, value: string): string {
  map.set(key, value);
  return value;
}
