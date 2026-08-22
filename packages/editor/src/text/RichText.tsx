import type { TextHandle } from '@openslides/core';
import { richTextExtensions } from '@openslides/richtext';
import Collaboration from '@tiptap/extension-collaboration';
import type { EditorEvents } from '@tiptap/react';
import { EditorContent, useEditor as useTipTap } from '@tiptap/react';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import { useEffect, useMemo, useRef } from 'react';
import type * as Y from 'yjs';
import { useActiveTextEditor } from './active-editor.tsx';
import { undoHandle } from './undo-handle.ts';

/**
 * The rich-text surface, bound to a `TextHandle`.
 *
 * TipTap edits the document directly now: `Collaboration` binds ProseMirror to
 * the element's `Y.XmlFragment`, so a keystroke is a CRDT change like any other
 * and two people can type in one box without either losing a word. Nothing above
 * this file learned about ProseMirror — the editor still sees a `TextHandle`,
 * and `packages/render` still receives HTML.
 *
 * Two things are load-bearing here and easy to get wrong:
 *
 * - **One undo stack.** The binding is handed the store's `Y.UndoManager`. Left
 *   to itself y-prosemirror builds a second one, and the symptom is undo that
 *   works inside a text box and does nothing outside it.
 * - **The store's manager must be told to track y-tiptap's writes**, which carry
 *   the sync plugin's key as their origin rather than the store's local origin,
 *   and must survive this component unmounting (see `undoHandle`).
 *
 * When the store has no native binding — a different `DeckStore` implementation,
 * or an element that has just been deleted — this falls back to the HTML round
 * trip, which merges coarsely but keeps the editor working.
 */

/**
 * The shape `TextHandle.native` has when the store is the Yjs one — declared
 * structurally rather than imported, because the editor talks to the `DeckStore`
 * port and must not acquire a dependency on one implementation of it.
 * `YjsTextBinding` in `@openslides/store-yjs` is the other half of this contract.
 */
interface TextBinding {
  fragment: Y.XmlFragment;
  undoManager: Y.UndoManager;
  boundary(): void;
}

function asBinding(native: unknown): TextBinding | undefined {
  const candidate = native as Partial<TextBinding> | undefined;
  return candidate?.fragment && candidate.undoManager && candidate.boundary
    ? (candidate as TextBinding)
    : undefined;
}

export interface RichTextProps {
  handle: TextHandle;
  editing: boolean;
  onExit(): void;
}

/** Matches y-prosemirror's own default, so undo granularity feels unchanged. */
const TYPING_PAUSE_MS = 500;

export function RichText({ handle, editing, onExit }: RichTextProps) {
  const { register } = useActiveTextEditor();
  const binding = asBinding(handle.native);
  const fragment = binding?.fragment;

  const extensions = useMemo(() => {
    if (!binding) return richTextExtensions;
    // Y.UndoManager.trackedOrigins is a plain Set, and this is the one place
    // that knows which origin y-tiptap writes under.
    binding.undoManager.trackedOrigins.add(ySyncPluginKey);
    return [
      ...richTextExtensions,
      Collaboration.configure({
        fragment: binding.fragment,
        // Not the manager itself — see `undoHandle`.
        yUndoOptions: { undoManager: undoHandle(binding.undoManager) },
      }),
    ];
  }, [binding]);

  const editor = useTipTap(
    {
      extensions,
      // With Collaboration the fragment *is* the content; passing `content` as
      // well would append a second copy of the text on every mount.
      ...(fragment ? {} : { content: handle.getHTML() }),
      editable: editing,
      autofocus: editing ? 'end' : false,
      // The canvas owns the surrounding gestures; the editor is only a text field.
      editorProps: { attributes: { class: 'os-richtext' } },
      ...(fragment ? {} : { onUpdate: ({ editor: i }) => handle.setHTML(i.getHTML()) }),
    },
    // Rebuild when the fragment identity changes — a different element, or one
    // whose content was replaced wholesale.
    [fragment],
  );

  useEffect(() => {
    editor?.setEditable(editing);
    if (editing) editor?.commands.focus('end');
  }, [editor, editing]);

  // Hand the formatting bar the instance it should drive, and take it back when
  // the caret leaves — a bar pointed at an unmounted editor is worse than none.
  useEffect(() => {
    if (!editor || !editing) return;
    register(editor);
    return () => register(null);
  }, [editor, editing, register]);

  // Undo granularity. The store's manager never groups on a timer, so a typing
  // session is closed here: once when it begins, and again after each pause.
  const pause = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (!editor || !binding || !editing) return;

    binding.boundary();
    const onTransaction = ({ transaction }: EditorEvents['transaction']): void => {
      if (!transaction.docChanged) return;
      clearTimeout(pause.current);
      pause.current = setTimeout(() => binding.boundary(), TYPING_PAUSE_MS);
    };

    editor.on('transaction', onTransaction);
    return () => {
      editor.off('transaction', onTransaction);
      clearTimeout(pause.current);
      // Leaving the box always ends the session, so the next edit anywhere is
      // its own undo step.
      binding.boundary();
    };
  }, [editor, binding, editing]);

  // Without a fragment the surface is a mirror of an HTML string, so remote
  // changes have to be pushed into it — but never under a live caret.
  useEffect(() => {
    if (!editor || fragment) return;
    return handle.subscribe(() => {
      if (editor.isFocused) return;
      const next = handle.getHTML();
      if (next !== editor.getHTML()) editor.commands.setContent(next, { emitUpdate: false });
    });
  }, [editor, handle, fragment]);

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
