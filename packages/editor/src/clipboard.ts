import { CLIPBOARD_MIME, parseClipboard, serializeSelection } from '@openslides/core';
import { useEffect } from 'react';
import { insertElement, isAvailable, getCommand, pasteInto, runCommand, type CommandContext } from './commands.ts';
import { insertImageFiles } from './images.ts';

/**
 * The system clipboard, rather than a copy of it kept in this tab.
 *
 * ⌘C already wrote the payload out, but ⌘V only ever read the in-memory copy —
 * so pasting into a second window of the same editor did nothing, and text or a
 * slide copied from anywhere else could not be pasted at all. The browser will
 * not let a keyboard handler *read* the clipboard, only a real paste event can,
 * which is why this listens for the events instead of binding the keys.
 *
 * The in-memory clipboard stays as the fallback: a browser may refuse clipboard
 * access entirely, and copy-then-paste inside one tab has to keep working when
 * it does.
 */
export function useClipboardEvents(context: CommandContext, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;

    const onCopy = (event: ClipboardEvent, andDelete: boolean): void => {
      if (isTypingTarget(event.target) || !event.clipboardData) return;
      const { slide, selection } = context;
      if (!slide || selection.length === 0) return;

      const payload = serializeSelection(slide, selection);
      event.preventDefault();
      // Both types: the private one is what a paste back into the editor reads,
      // the plain one is what makes the payload survive a text editor in between.
      event.clipboardData.setData(CLIPBOARD_MIME, payload);
      event.clipboardData.setData('text/plain', payload);
      context.ui.getState().setClipboard(payload);

      if (andDelete && isAvailable(getCommand('delete'), context)) runCommand('delete', context);
    };

    const onPaste = (event: ClipboardEvent): void => {
      if (isTypingTarget(event.target) || context.readOnly || !context.slide) return;
      const data = event.clipboardData;
      if (!data) return;

      // A screenshot arrives as a file with no name and no text beside it.
      const files = [...data.files].filter((file) => file.type.startsWith('image/'));
      if (files.length > 0) {
        event.preventDefault();
        void insertImageFiles(context, files);
        return;
      }

      const text = data.getData(CLIPBOARD_MIME) || data.getData('text/plain');
      if (!text) return;
      event.preventDefault();

      const elements = parseClipboard(text);
      if (elements) {
        pasteInto(context, context.slide, text);
        return;
      }

      // Anything else that is text becomes a text box — pasting a paragraph
      // from a document is how a lot of slides start.
      insertElement(context, 'text', { html: asParagraphs(text) }, { edit: false });
    };

    const copy = (event: ClipboardEvent): void => onCopy(event, false);
    const cut = (event: ClipboardEvent): void => onCopy(event, true);

    document.addEventListener('copy', copy);
    document.addEventListener('cut', cut);
    document.addEventListener('paste', onPaste);
    return () => {
      document.removeEventListener('copy', copy);
      document.removeEventListener('cut', cut);
      document.removeEventListener('paste', onPaste);
    };
  }, [context, enabled]);
}

/** A text box's content is HTML, and pasted text is not. */
function asParagraphs(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => `<p>${escapeHtml(line) || '<br>'}</p>`)
    .join('');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** A field, or a text box being edited, owns its own clipboard. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || Boolean(target.closest('input, textarea, select'));
}
