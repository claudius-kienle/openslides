import * as RadixToolbar from '@radix-ui/react-toolbar';
import * as Tooltip from '@radix-ui/react-tooltip';
import type { ComponentPropsWithRef, ReactNode } from 'react';
import { formatShortcut } from '../hotkeys.ts';

/**
 * An icon button that says what it does.
 *
 * Every control in the chrome is a 14px glyph, which is fine once you know the
 * editor and useless the first time you open it. The tooltip is therefore not
 * decoration: it is the only label most of these buttons have, and it carries
 * the keyboard shortcut, so the toolbar teaches its own shortcuts instead of
 * hiding them in a document nobody reads.
 *
 * Both bars are Radix toolbars, which is where arrow-key navigation between
 * controls and the `toolbar` ARIA role come from — behaviour worth having and
 * not worth hand-rolling. Everything below must therefore live inside a
 * `<Bar>`.
 */
export interface ToolbarButtonProps extends Omit<ComponentPropsWithRef<'button'>, 'title'> {
  label: string;
  /** Command shortcut in `hotkeys.ts` syntax, or an already-formatted string. */
  shortcut?: string;
  /** Drawn pressed — for toggles, where the state is the whole point. */
  active?: boolean;
  children: ReactNode;
}

export function ToolbarButton({ label, shortcut, active, children, ...rest }: ToolbarButtonProps) {
  return (
    <Hinted label={label} shortcut={shortcut}>
      <RadixToolbar.Button
        aria-label={label}
        aria-pressed={active}
        data-active={active ? '' : undefined}
        {...rest}
      >
        {children}
      </RadixToolbar.Button>
    </Hinted>
  );
}

/**
 * One item of a toggle group — same look, with radio or checkbox meaning.
 *
 * `active` is passed rather than read from Radix's own `data-state`: the tooltip
 * wrapping this button sets `data-state` too (open/closed), and whichever
 * component clones the element last wins. Two libraries writing one attribute is
 * a silent styling bug, so pressed-ness gets an attribute of its own.
 */
export function ToolbarToggle({
  value,
  label,
  shortcut,
  active,
  children,
}: {
  value: string;
  label: string;
  shortcut?: string;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <Hinted label={label} shortcut={shortcut}>
      <RadixToolbar.ToggleItem value={value} aria-label={label} data-active={active ? '' : undefined}>
        {children}
      </RadixToolbar.ToggleItem>
    </Hinted>
  );
}

function Hinted({
  label,
  shortcut,
  children,
}: {
  label: string;
  shortcut?: string;
  children: ReactNode;
}) {
  // Commands carry `mod+b`; a caller with a ready-made "⌘B" passes it through.
  const hint = shortcut?.includes('+') ? formatShortcut(shortcut) : shortcut;

  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="os-tooltip" sideOffset={6}>
          {label}
          {hint && <span className="os-tooltip__shortcut">{hint}</span>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export const Bar = RadixToolbar.Root;
export const BarSeparator = RadixToolbar.Separator;
export const BarToggleGroup = RadixToolbar.ToggleGroup;
