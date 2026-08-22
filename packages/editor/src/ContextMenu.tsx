import * as Menu from '@radix-ui/react-context-menu';
import type { ReactNode } from 'react';
import { getCommand, isAvailable, runCommand, type CommandId } from './commands.ts';
import { useCommandContext } from './context.tsx';
import { formatShortcut } from './hotkeys.ts';

/**
 * Right-click menu. Every entry is a command id, so an item cannot drift from
 * the shortcut that claims to do the same thing, and `enabled` is asked rather
 * than re-derived here.
 */
const SECTIONS: CommandId[][] = [
  ['cut', 'copy', 'paste', 'duplicate', 'delete'],
  ['group', 'ungroup', 'lock', 'unlock'],
  ['bringToFront', 'bringForward', 'sendBackward', 'sendToBack'],
  ['addFragment', 'removeFragment'],
  ['selectAll', 'addSlide', 'duplicateSlide', 'deleteSlide'],
];

export function CanvasContextMenu({ children }: { children: ReactNode }) {
  const context = useCommandContext();

  return (
    <Menu.Root>
      <Menu.Trigger asChild>{children}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="os-menu" onCloseAutoFocus={(event) => event.preventDefault()}>
          {SECTIONS.map((section, index) => (
            <div key={index}>
              {index > 0 && <Menu.Separator className="os-menu__separator" />}
              {section.map((id) => {
                const command = getCommand(id);
                return (
                  <Menu.Item
                    key={id}
                    className="os-menu__item"
                    disabled={!isAvailable(command, context)}
                    onSelect={() => runCommand(id, context)}
                  >
                    <span>{command.label}</span>
                    {command.shortcut && (
                      <span className="os-menu__shortcut">{formatShortcut(command.shortcut)}</span>
                    )}
                  </Menu.Item>
                );
              })}
            </div>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
