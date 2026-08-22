import * as Dropdown from '@radix-ui/react-dropdown-menu';
import type { ElementType } from '@openslides/schema';
import type { ReactNode } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  Film,
  Image as ImageIcon,
  Globe,
  PanelLeft,
  PanelRight,
  Plus,
  Redo2,
  Square,
  Type,
  Undo2,
} from 'lucide-react';
import { getCommand, insertElement, runCommand, type CommandId } from './commands.ts';
import { useCommandContext, useDeck, useEditor, useUI } from './context.tsx';
import { formatShortcut } from './hotkeys.ts';
import { ELEMENT_LABELS, INSERTABLE_TYPES } from './panels/inspector/registry.tsx';
import { Avatars } from './presence/Avatars.tsx';

const TYPE_ICONS: Record<ElementType, typeof Type> = {
  text: Type,
  shape: Square,
  image: ImageIcon,
  code: Code2,
  iframe: Globe,
  video: Film,
};

/**
 * The default chrome. Hosts embedding the editor can replace it wholesale
 * through `DeckEditor`'s `toolbar` prop; everything it does goes through the
 * command table, so a replacement cannot get out of step.
 */
export function Toolbar() {
  const { ui } = useEditor();
  const context = useCommandContext();
  const deck = useDeck();
  const zoom = useUI((s) => s.zoom);
  const panels = useUI((s) => s.panels);

  const index = Math.max(0, deck.slides.findIndex((slide) => slide.id === context.slide?.id));

  return (
    <div className="os-toolbar">
      <div className="os-toolbar__group">
        <button type="button" title="Slides panel" onClick={() => ui.getState().togglePanel('slides')}>
          <PanelLeft size={14} opacity={panels.slides ? 1 : 0.4} />
        </button>
      </div>

      <div className="os-toolbar__group">
        <Dropdown.Root>
          <Dropdown.Trigger asChild>
            <button type="button" className="os-button--primary">
              <Plus size={14} /> Insert
            </button>
          </Dropdown.Trigger>
          <Dropdown.Portal>
            <Dropdown.Content
              className="os-menu"
              sideOffset={6}
              align="start"
              // Radix returns focus to the trigger when the menu closes, which
              // would leave the next keystroke — ⌘⏎ for a new slide, say —
              // reopening this menu instead of reaching the editor.
              onCloseAutoFocus={(event) => event.preventDefault()}
            >
              {INSERTABLE_TYPES.map((type) => {
                const Icon = TYPE_ICONS[type];
                return (
                  <Dropdown.Item
                    key={type}
                    className="os-menu__item"
                    onSelect={() => insertElement(context, type)}
                  >
                    <span>
                      <Icon size={13} /> {ELEMENT_LABELS[type]}
                    </span>
                  </Dropdown.Item>
                );
              })}
            </Dropdown.Content>
          </Dropdown.Portal>
        </Dropdown.Root>
      </div>

      <div className="os-toolbar__group">
        <ToolbarCommand id="undo" title="Undo">
          <Undo2 size={14} />
        </ToolbarCommand>
        <ToolbarCommand id="redo" title="Redo">
          <Redo2 size={14} />
        </ToolbarCommand>
      </div>

      <div className="os-toolbar__group">
        <ToolbarCommand id="previousSlide" title="Previous slide">
          <ChevronLeft size={14} />
        </ToolbarCommand>
        <span className="os-toolbar__label">
          {index + 1} / {deck.slides.length}
        </span>
        <ToolbarCommand id="nextSlide" title="Next slide">
          <ChevronRight size={14} />
        </ToolbarCommand>
      </div>

      <div className="os-toolbar__spacer" />

      <Avatars />

      <div className="os-toolbar__group">
        <span className="os-toolbar__label">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => ui.getState().setZoom(zoom, 'fit')}>
          Fit
        </button>
        <button type="button" title="Inspector" onClick={() => ui.getState().togglePanel('inspector')}>
          <PanelRight size={14} opacity={panels.inspector ? 1 : 0.4} />
        </button>
      </div>
    </div>
  );
}

function ToolbarCommand({
  id,
  title,
  children,
}: {
  id: CommandId;
  title: string;
  children: ReactNode;
}) {
  const context = useCommandContext();
  const command = getCommand(id);
  const hint = command.shortcut ? ` (${formatShortcut(command.shortcut)})` : '';

  return (
    <button
      type="button"
      title={`${title}${hint}`}
      disabled={!command.enabled(context)}
      onClick={() => runCommand(id, context)}
    >
      {children}
    </button>
  );
}
