import type { TextHandle } from '@openslides/core';
import TextAlign from '@tiptap/extension-text-align';
import { EditorContent, useEditor as useTipTap } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect } from 'react';

/**
 * The rich-text surface, bound to a `TextHandle`.
 *
 * TipTap is confined to this file, and it never sees the document: it reads and
 * writes HTML through the handle, which the store backs however it likes. Today
 * that is a plain string; when `y-prosemirror` lands the handle will expose a
 * `Y.XmlFragment` through `native` and only this file changes — the editor above
 * it, and the document below it, stay as they are.
 *
 * Until then TipTap owns undo while the box is focused, and the document sees
 * the editing session as one step. That is a real seam, not a finished story.
 */
export interface RichTextProps {
  handle: TextHandle;
  editing: boolean;
  onExit(): void;
}

export function RichText({ handle, editing, onExit }: RichTextProps) {
  const editor = useTipTap({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4] } }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
    ],
    content: handle.getHTML(),
    editable: editing,
    autofocus: editing ? 'end' : false,
    // The canvas owns the surrounding gestures; the editor is only a text field.
    editorProps: { attributes: { class: 'os-richtext' } },
    onUpdate: ({ editor: instance }) => handle.setHTML(instance.getHTML()),
  });

  useEffect(() => {
    editor?.setEditable(editing);
    if (editing) editor?.commands.focus('end');
  }, [editor, editing]);

  // A collaborator's edit — or an undo — must reach the surface, but replacing
  // the content under the caret while someone is typing would be hostile.
  useEffect(() => {
    if (!editor) return;
    return handle.subscribe(() => {
      if (editor.isFocused) return;
      const next = handle.getHTML();
      if (next !== editor.getHTML()) editor.commands.setContent(next, { emitUpdate: false });
    });
  }, [editor, handle]);

  useEffect(() => {
    if (!editor || !editing) return;

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onExit();
      }
    };
    const element = editor.view.dom;
    element.addEventListener('keydown', onKeyDown);
    return () => element.removeEventListener('keydown', onKeyDown);
  }, [editor, editing, onExit]);

  return <EditorContent editor={editor} className="os-richtext__host" />;
}
