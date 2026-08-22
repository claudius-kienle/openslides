import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { useEffect, useState } from 'react';
import type { ElementType } from '@openslides/schema';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Film,
  Image as ImageIcon,
  Globe,
  Keyboard,
  Minus,
  PanelLeft,
  PanelRight,
  MoreHorizontal,
  Plus,
  Redo2,
  Square,
  Type,
  Undo2,
} from 'lucide-react';
import { getCommand, insertElement, isAvailable, runCommand, type CommandId } from './commands.ts';
import { useCommandContext, useDeck, useEditor, useUI } from './context.tsx';
import { ELEMENT_LABELS, INSERTABLE_TYPES } from './panels/inspector/registry.tsx';
import { Avatars } from './presence/Avatars.tsx';
import { Bar, BarSeparator, ToolbarButton } from './ui/ToolbarButton.tsx';
import { ZOOM_STEPS } from './zoom.ts';

const TYPE_ICONS: Record<ElementType, typeof Type> = {
  text: Type,
  shape: Square,
  image: ImageIcon,
  code: Code2,
  iframe: Globe,
  video: Film,
};

/**
 * The three things people reach for first get their own buttons; everything
 * else is one menu away. A single "Insert ▾" was one click cheaper to build and
 * one click too many to use — nobody opens a menu to find out whether the
 * editor has text boxes.
 */
const PRIMARY_INSERTS: ElementType[] = ['text', 'image', 'shape'];

/**
 * The default chrome. Hosts embedding the editor can replace it wholesale
 * through `DeckEditor`'s `toolbar` prop; everything it does goes through the
 * command table, so a replacement cannot get out of step.
 */
export function Toolbar() {
  const { ui, readOnly } = useEditor();
  const context = useCommandContext();
  const deck = useDeck();
  const zoom = useUI((s) => s.zoom);
  const panels = useUI((s) => s.panels);

  const index = Math.max(0, deck.slides.findIndex((slide) => slide.id === context.slide?.id));

  return (
    <Bar className="os-toolbar" aria-label="Editor">
      <ToolbarButton
        label={panels.slides ? 'Hide slides' : 'Show slides'}
        onClick={() => ui.getState().togglePanel('slides')}
      >
        <PanelLeft size={14} opacity={panels.slides ? 1 : 0.4} />
      </ToolbarButton>

      <BarSeparator className="os-toolbar__separator" />

      {/* Everything between here and the next separator makes a change, so a
          reader is shown none of it rather than a row of dead buttons. */}
      {!readOnly && (
        <>
          <button
            type="button"
            className="os-button--primary"
            onClick={() => runCommand('addSlide', context)}
          >
            <Plus size={14} /> New slide
          </button>

          <div className="os-toolbar__group">
            {PRIMARY_INSERTS.map((type) => {
              const Icon = TYPE_ICONS[type];
              return (
                <button key={type} type="button" onClick={() => insertElement(context, type)}>
                  <Icon size={14} /> {ELEMENT_LABELS[type]}
                </button>
              );
            })}

            <Dropdown.Root>
              <Dropdown.Trigger asChild>
                <button type="button" aria-label="More elements">
                  <MoreHorizontal size={14} />
                  <ChevronDown size={13} />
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

          <BarSeparator className="os-toolbar__separator" />

          <div className="os-toolbar__group">
            <ToolbarCommand id="undo" label="Undo">
              <Undo2 size={14} />
            </ToolbarCommand>
            <ToolbarCommand id="redo" label="Redo">
              <Redo2 size={14} />
            </ToolbarCommand>
          </div>

          <BarSeparator className="os-toolbar__separator" />
        </>
      )}

      <div className="os-toolbar__group">
        <ToolbarCommand id="previousSlide" label="Previous slide">
          <ChevronLeft size={14} />
        </ToolbarCommand>
        <span className="os-toolbar__label">
          {index + 1} / {deck.slides.length}
        </span>
        <ToolbarCommand id="nextSlide" label="Next slide">
          <ChevronRight size={14} />
        </ToolbarCommand>
      </div>

      <span className="os-toolbar__spacer" />

      <SavedNote />
      <Avatars />

      <div className="os-toolbar__group os-toolbar__zoom">
        <ToolbarCommand id="zoomOut" label="Zoom out">
          <Minus size={14} />
        </ToolbarCommand>
        <Dropdown.Root>
          <Dropdown.Trigger asChild>
            <button type="button" className="os-toolbar__label" aria-label="Zoom">
              {Math.round(zoom * 100)}%
            </button>
          </Dropdown.Trigger>
          <Dropdown.Portal>
            <Dropdown.Content className="os-menu" sideOffset={6} align="end">
              <Dropdown.Item
                className="os-menu__item"
                onSelect={() => runCommand('zoomFit', context)}
              >
                <span>Fit to window</span>
              </Dropdown.Item>
              {ZOOM_STEPS.map((step) => (
                <Dropdown.Item
                  key={step}
                  className="os-menu__item"
                  onSelect={() => ui.getState().setZoom(step)}
                >
                  <span>{Math.round(step * 100)}%</span>
                </Dropdown.Item>
              ))}
            </Dropdown.Content>
          </Dropdown.Portal>
        </Dropdown.Root>
        <ToolbarCommand id="zoomIn" label="Zoom in">
          <Plus size={14} />
        </ToolbarCommand>
      </div>

      <BarSeparator className="os-toolbar__separator" />

      <ToolbarCommand id="shortcuts" label="Keyboard shortcuts">
        <Keyboard size={14} />
      </ToolbarCommand>
      <ToolbarButton
        label={panels.inspector ? 'Hide format panel' : 'Show format panel'}
        onClick={() => ui.getState().togglePanel('inspector')}
      >
        <PanelRight size={14} opacity={panels.inspector ? 1 : 0.4} />
      </ToolbarButton>
    </Bar>
  );
}

/**
 * The answer to ⌘S.
 *
 * It appears when the key is pressed and fades on its own, because the fact it
 * states is permanent: there is no save step, and a person who has just been
 * stopped from saving deserves to be told why rather than left wondering
 * whether the keystroke did anything.
 */
const SAVED_NOTE_MS = 2400;

function SavedNote() {
  const savedAt = useUI((s) => s.savedAt);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!savedAt) return;
    setVisible(true);
    const timer = setTimeout(() => setVisible(false), SAVED_NOTE_MS);
    return () => clearTimeout(timer);
  }, [savedAt]);

  if (!visible) return null;
  return (
    <span className="os-toolbar__note" role="status">
      Saved — changes save themselves
    </span>
  );
}

function ToolbarCommand({
  id,
  label,
  children,
}: {
  id: CommandId;
  label: string;
  children: React.ReactNode;
}) {
  const context = useCommandContext();
  const command = getCommand(id);

  return (
    <ToolbarButton
      label={label}
      shortcut={command.shortcut}
      disabled={!isAvailable(command, context)}
      onClick={() => runCommand(id, context)}
    >
      {children}
    </ToolbarButton>
  );
}
