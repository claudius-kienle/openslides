import { getSchema } from '@tiptap/core';
import type { Schema } from '@tiptap/pm/model';
import { richTextExtensions } from './extensions.ts';

/**
 * The ProseMirror schema behind `richTextExtensions`.
 *
 * Needed outside the editor: converting a `Y.XmlFragment` to HTML requires
 * knowing which nodes and marks are legal, and that happens in the store — and
 * in Node, during tests and any future export worker.
 */
export const richTextSchema: Schema = getSchema(richTextExtensions);
