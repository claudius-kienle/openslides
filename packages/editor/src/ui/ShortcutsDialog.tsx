import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { commandEntries, type Command } from '../commands.ts';
import { useEditor, useUI } from '../context.tsx';
import { formatShortcut } from '../hotkeys.ts';

/**
 * The shortcut sheet, generated from the command table.
 *
 * Nothing here is a second list to keep in step: a command that gains a
 * shortcut appears in this dialog on the next render, and one that loses it
 * disappears. Which is the point — a hand-written cheat sheet is wrong within a
 * month, and a wrong cheat sheet is worse than none.
 */
const GROUP_LABELS: Record<Command['group'], string> = {
  edit: 'Editing',
  arrange: 'Arranging',
  slide: 'Slides',
  effects: 'Effects',
  view: 'View',
};

const GROUP_ORDER: Command['group'][] = ['edit', 'slide', 'arrange', 'effects', 'view'];

/** Shortcuts TipTap owns while a text box is focused, which no command declares. */
const TEXT_SHORTCUTS: [string, string][] = [
  ['mod+b', 'Bold'],
  ['mod+i', 'Italic'],
  ['mod+u', 'Underline'],
  ['mod+k', 'Link'],
  ['Enter', 'New paragraph'],
  ['Esc', 'Finish editing'],
];

export function ShortcutsDialog() {
  const { ui } = useEditor();
  const open = useUI((s) => s.shortcutsOpen);

  const groups = GROUP_ORDER.map((group) => ({
    group,
    commands: commandEntries().filter(([, command]) => command.group === group && command.shortcut),
  })).filter(({ commands }) => commands.length > 0);

  return (
    <Dialog.Root open={open} onOpenChange={(next) => ui.getState().setShortcutsOpen(next)}>
      <Dialog.Portal>
        <Dialog.Overlay className="os-dialog__overlay" />
        <Dialog.Content className="os-dialog" aria-describedby={undefined}>
          <header className="os-dialog__header">
            <Dialog.Title>Keyboard shortcuts</Dialog.Title>
            <Dialog.Close asChild>
              <button type="button" aria-label="Close">
                <X size={14} />
              </button>
            </Dialog.Close>
          </header>

          <div className="os-dialog__body">
            {groups.map(({ group, commands }) => (
              <section key={group} className="os-shortcuts__group">
                <h3>{GROUP_LABELS[group]}</h3>
                {commands.map(([id, command]) => (
                  <Shortcut key={id} label={command.label} keys={formatShortcut(command.shortcut!)} />
                ))}
              </section>
            ))}

            <section className="os-shortcuts__group">
              <h3>While editing text</h3>
              {TEXT_SHORTCUTS.map(([keys, label]) => (
                <Shortcut
                  key={label}
                  label={label}
                  keys={keys.includes('+') ? formatShortcut(keys) : keys}
                />
              ))}
            </section>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Shortcut({ label, keys }: { label: string; keys: string }) {
  return (
    <div className="os-shortcuts__row">
      <span>{label}</span>
      <kbd>{keys}</kbd>
    </div>
  );
}
