import type * as Y from 'yjs';

/**
 * A disposable handle onto a long-lived `Y.UndoManager`.
 *
 * y-tiptap's undo plugin calls `destroy()` on whatever manager it is given when
 * its view goes away. That is right for a manager it created and wrong for
 * ours, which belongs to the document and has to outlive every text box on
 * every slide. The failure is quiet and total: undo works until the first time a
 * text box is unmounted, and then does nothing for the rest of the session —
 * including for drags and inserts, which never went near ProseMirror.
 *
 * So the plugin is handed this instead. It forwards everything to the real
 * manager, remembers the listeners the plugin registered *through it*, and on
 * `destroy()` removes exactly those — which is all the plugin actually needs —
 * leaving the document's undo history intact.
 */
/** The plugin registers by name and value; neither side needs the payload type. */
type Listener = (...args: never[]) => void;

export function undoHandle(manager: Y.UndoManager): Y.UndoManager {
  const listeners: Array<[string, Listener]> = [];
  const off = manager.off.bind(manager) as (event: string, listener: Listener) => void;

  return new Proxy(manager, {
    get(target, property, receiver) {
      if (property === 'destroy') {
        return () => {
          for (const [event, listener] of listeners) off(event, listener);
          listeners.length = 0;
        };
      }

      if (property === 'on' || property === 'once') {
        return (event: string, listener: Listener) => {
          listeners.push([event, listener]);
          (target[property] as (e: string, l: Listener) => void).call(target, event, listener);
        };
      }

      const value = Reflect.get(target, property, receiver);
      // Bind to the real manager: its methods read private fields, which a
      // proxy receiver does not have.
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
