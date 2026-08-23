import { Mathematics } from '@tiptap/extension-mathematics';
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
 *
 * **Maths is two nodes, not one.** `InlineMath` sits in a sentence and
 * `BlockMath` stands on its own line — the same split slides.com settled on,
 * and the one real decks need: a formula named mid-clause is not the same thing
 * as a displayed equation. Both store LaTeX source in a `latex` attribute and
 * nothing else, which is what lets `packages/render` decide how to draw them.
 */
export interface RichTextOptions {
  /**
   * KaTeX macros, which are a property of a *deck* rather than of the product —
   * an author's private preamble travels with the document that uses it. The
   * editing surface needs them to draw a formula while it is being typed;
   * `packages/render` reads the same table off `meta.mathMacros`.
   */
  mathMacros?: Record<string, string>;
}

export function buildRichTextExtensions(options: RichTextOptions = {}) {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4] },
      undoRedo: false,
      trailingNode: false,
    }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Mathematics.configure({
      katexOptions: {
        // A deck should show a broken formula, not lose it: KaTeX renders
        // unparseable source in red rather than throwing, which is the same
        // thing the renderer's fallback does when KaTeX is not there at all.
        throwOnError: false,
        ...(options.mathMacros ? { macros: options.mathMacros } : null),
      },
    }),
  ];
}

/**
 * The schema-defining list.
 *
 * Macros change how a formula is *drawn*, never which nodes are legal, so the
 * document schema does not depend on them — which matters, because this list is
 * what `htmlToFragment` and `fragmentToHTML` are built from and those must mean
 * the same thing for every deck.
 */
export const richTextExtensions = buildRichTextExtensions();
