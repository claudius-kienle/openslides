import * as Y from 'yjs';
import {
  elementsArray,
  newTextFragment,
  slidesArray,
  TEXT_CONTENT_KEY,
  type YElement,
  type YSlide,
} from './y-shapes.ts';

/**
 * Converts documents written before text became collaborative.
 *
 * Those store an `html` string on the element; text now lives in a
 * `Y.XmlFragment`. This is the only migration that can lose someone's writing,
 * so it is deliberately dull: it runs inside one transaction under a transient
 * origin (never undoable), it only ever touches elements that still have a
 * string and no fragment, and running it twice does nothing the second time.
 *
 * Two clients racing to migrate the same document both produce a fragment with
 * the same content; whichever `set` wins, the text is the same.
 */
export function migrateTextContent(doc: Y.Doc, origin: unknown): number {
  let migrated = 0;

  doc.transact(() => {
    for (const slide of slidesArray(doc).toArray()) {
      for (const element of elementsArray(slide).toArray()) {
        if (migrateElement(element)) migrated++;
      }
      migrateChildren(slide);
    }
  }, origin);

  return migrated;
}

function migrateChildren(slide: YSlide): void {
  const children = slide.get('children') as Y.Array<YSlide> | undefined;
  for (const child of children?.toArray() ?? []) {
    for (const element of elementsArray(child).toArray()) migrateElement(element);
    migrateChildren(child);
  }
}

function migrateElement(element: YElement): boolean {
  if (element.get('type') !== 'text') return false;

  const html = element.get('html');
  const alreadyMigrated = element.get(TEXT_CONTENT_KEY) instanceof Y.XmlFragment;

  if (alreadyMigrated) {
    // A fragment exists, so the string is a leftover from a client that had not
    // migrated yet. Drop it rather than leaving two versions of the same text.
    if (typeof html === 'string') element.delete('html');
    return false;
  }

  if (typeof html !== 'string') return false;

  element.set(TEXT_CONTENT_KEY, newTextFragment(html));
  element.delete('html');
  return true;
}
