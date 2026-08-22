import { generateHTML, generateJSON } from '@tiptap/html';
import { prosemirrorJSONToYXmlFragment, yXmlFragmentToProsemirrorJSON } from 'y-prosemirror';
import type * as Y from 'yjs';
import { richTextExtensions } from './extensions.ts';
import { richTextSchema } from './schema.ts';

/**
 * The bridge between the collaborative representation and the rendered one.
 *
 * `packages/render` consumes `html: string` and knows nothing about ProseMirror
 * or Yjs. Rather than storing both — which is two truths, and one of them
 * eventually stale — the document stores the fragment and derives the HTML here,
 * on every read, from the one schema.
 */

/** Empty text elements still need a paragraph, or the editor opens with no cursor. */
const EMPTY_DOC = { type: 'doc', content: [{ type: 'paragraph' }] };

export function fragmentToHTML(fragment: Y.XmlFragment): string {
  const json = yXmlFragmentToProsemirrorJSON(fragment);
  const doc = json.content?.length ? json : EMPTY_DOC;
  return generateHTML(doc, richTextExtensions);
}

/**
 * Fills an empty fragment from an HTML string. Used when seeding a document and
 * when migrating one written before text became collaborative — never on an
 * already-populated fragment, which would duplicate its content.
 */
export function htmlToFragment(html: string, fragment: Y.XmlFragment): void {
  const json = html.trim() ? generateJSON(html, richTextExtensions) : EMPTY_DOC;
  prosemirrorJSONToYXmlFragment(richTextSchema, json, fragment);
}

/**
 * Normalises authored HTML through the same pipeline the document will use.
 *
 * Fixtures and tests write HTML by hand; the round trip through ProseMirror
 * closes tags, drops unknown attributes and orders marks its own way. Passing
 * hand-written HTML through this makes what you wrote and what the document
 * would produce the same string.
 */
export function normaliseHTML(html: string): string {
  return generateHTML(html.trim() ? generateJSON(html, richTextExtensions) : EMPTY_DOC, richTextExtensions);
}
