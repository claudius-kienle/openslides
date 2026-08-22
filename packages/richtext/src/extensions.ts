import TextAlign from '@tiptap/extension-text-align';
import StarterKit from '@tiptap/starter-kit';

/**
 * What rich text *is*, in this product — defined exactly once.
 *
 * The editor configures TipTap from this list, and the schema derived from it is
 * what converts a collaborative fragment back into HTML for the renderer. Two
 * definitions would eventually disagree about what a heading is, and the
 * disagreement would surface as text that changes shape when you present it.
 *
 * `history` is off deliberately: with the collaborative binding, undo belongs to
 * the document's `Y.UndoManager`, not to a second stack inside the text box.
 */
export const richTextExtensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3, 4] },
    undoRedo: false,
  }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
];
