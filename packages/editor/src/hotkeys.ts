import { useEffect } from 'react';
import { commandEntries, getCommand, isAvailable, runCommand, type CommandContext, type CommandId } from './commands.ts';

/**
 * Keyboard shortcuts, read straight off the command table.
 *
 * Deliberately hand-rolled rather than pulled from a library: the bindings are
 * already declared next to the commands they invoke, so all that is missing is
 * turning a KeyboardEvent into the same string. That keeps one source of truth
 * for "what does ⌘G do", which the menu and the tooltip also read.
 */

const isMac = typeof navigator !== 'undefined' && /Mac|iP(hone|ad)/.test(navigator.platform);

/**
 * Key names as people write them, not as `KeyboardEvent` spells them.
 * `pagedown` in a shortcut sheet reads like a typo.
 */
const KEY_LABELS: Record<string, string> = {
  left: '←',
  right: '→',
  up: '↑',
  down: '↓',
  enter: '↵',
  delete: 'Del',
  backspace: '⌫',
  pagedown: 'PgDn',
  pageup: 'PgUp',
  escape: 'Esc',
  space: 'Space',
  tab: 'Tab',
  f2: 'F2',
  f5: 'F5',
};

/** `mod` is ⌘ on macOS and Ctrl everywhere else. */
export function formatShortcut(shortcut: string): string {
  const first = shortcut.split(',')[0]!.trim();
  return first
    .replace('mod', isMac ? '⌘' : 'Ctrl')
    .replace('shift', isMac ? '⇧' : 'Shift')
    .replace('alt', isMac ? '⌥' : 'Alt')
    .split('+')
    .map((part) => KEY_LABELS[part] ?? (part.length === 1 ? part.toUpperCase() : part))
    .join(isMac ? '' : '+');
}

/**
 * One combo may name several commands, and the first available one runs.
 *
 * That is what lets ↑ nudge the selected element and, with nothing selected,
 * move to the previous slide — two honest commands with honest labels, rather
 * than one command whose name has to lie about half of what it does. Order is
 * declaration order in the table, so the more specific command is listed first.
 */
const bindings = new Map<string, CommandId[]>();
for (const [id, command] of commandEntries()) {
  for (const shortcut of command.shortcut?.split(',') ?? []) {
    const combo = normalise(shortcut.trim());
    bindings.set(combo, [...(bindings.get(combo) ?? []), id]);
  }
}

function normalise(shortcut: string): string {
  const parts = shortcut.toLowerCase().split('+');
  const key = parts.pop() ?? '';
  return [
    parts.includes('mod') ? 'mod' : '',
    parts.includes('shift') ? 'shift' : '',
    parts.includes('alt') ? 'alt' : '',
    key,
  ].join('+');
}

function comboOf(event: KeyboardEvent): string {
  const key = event.key.toLowerCase();
  return [
    isMac ? (event.metaKey ? 'mod' : '') : event.ctrlKey ? 'mod' : '',
    event.shiftKey ? 'shift' : '',
    event.altKey ? 'alt' : '',
    key === ' ' ? 'space' : key.startsWith('arrow') ? key.slice(5) : key,
  ].join('+');
}

/** Text inputs own their own keyboard; only Escape gets through. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || Boolean(target.closest('input, textarea, select'));
}

export function useHotkeys(context: CommandContext, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        context.ui.getState().clearSelection();
        return;
      }
      if (isTypingTarget(event.target)) return;

      const candidates = bindings.get(comboOf(event));
      if (!candidates) return;

      // Clipboard keys belong to the browser: it answers them with an event
      // that carries the clipboard itself, and intercepting the keystroke is
      // exactly how that event stops arriving. See `Command.native`.
      if (candidates.every((candidate) => getCommand(candidate).native)) return;

      const id = candidates.find((candidate) => isAvailable(getCommand(candidate), context));
      // Swallow the browser default either way: ⌘D should never bookmark the
      // page just because nothing is selected, and ⌘S should never offer to
      // save the document as a file.
      event.preventDefault();
      if (id) runCommand(id, context);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [context, enabled]);
}
