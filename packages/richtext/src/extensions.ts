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
 * Two of StarterKit's defaults are off deliberately:
 *
 * - `undoRedo`, because with the collaborative binding undo belongs to the
 *   document's `Y.UndoManager`, not to a second stack inside the text box.
 * - `trailingNode`, which appends an empty paragraph after the last block so
 *   there is always somewhere to click. That is a fine idea for a page-shaped
 *   editor and wrong here twice over: the paragraph is written into the CRDT, so
 *   it reaches the presentation and every collaborator; and a text box is
 *   vertically centred in its element, so an invisible extra line shifts the
 *   words upwards the moment you double-click them.
 */
export const richTextExtensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3, 4] },
    undoRedo: false,
    trailingNode: false,
  }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
];
