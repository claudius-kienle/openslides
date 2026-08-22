import type { Editor } from '@tiptap/react';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

/**
 * The text editor that currently has the caret, if any.
 *
 * The formatting bar has to drive the same ProseMirror instance the canvas is
 * showing, and it lives in the chrome rather than inside the text box — so the
 * two need somewhere to meet. This is that place: `RichText` registers itself
 * while it is being edited, and anything in the editor can ask what is focused.
 *
 * `version` is the other half. Whether "bold" is currently on is a property of
 * the selection, not of React state, so toolbars have to re-render on every
 * transaction; the counter gives them something to depend on.
 */
interface ActiveTextEditor {
  editor: Editor | null;
  version: number;
  register(editor: Editor | null): void;
}

const ActiveTextEditorContext = createContext<ActiveTextEditor | null>(null);

export function ActiveTextEditorProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ editor: Editor | null; version: number }>({
    editor: null,
    version: 0,
  });

  const register = useCallback((editor: Editor | null) => {
    setState((previous) => {
      if (previous.editor === editor) return previous;
      previous.editor?.off('transaction');
      if (editor) {
        // Any transaction can move the caret between a bold word and a plain
        // one, so the toolbar is refreshed on all of them rather than guessing
        // which ones matter.
        editor.on('transaction', () =>
          setState((current) =>
            current.editor === editor ? { ...current, version: current.version + 1 } : current,
          ),
        );
      }
      return { editor, version: previous.version + 1 };
    });
  }, []);

  const value = useMemo(
    () => ({ editor: state.editor, version: state.version, register }),
    [state.editor, state.version, register],
  );

  return <ActiveTextEditorContext.Provider value={value}>{children}</ActiveTextEditorContext.Provider>;
}

/**
 * Returns the focused editor, or null. Safe outside the provider — a host that
 * assembles its own chrome simply gets no formatting bar.
 */
export function useActiveTextEditor(): ActiveTextEditor {
  return useContext(ActiveTextEditorContext) ?? { editor: null, version: 0, register: () => {} };
}
