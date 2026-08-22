import type { ElementType } from '@openslides/schema';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import * as Popover from '@radix-ui/react-popover';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Code,
  Copy,
  Italic,
  Link2,
  List,
  ListOrdered,
  MoveDown,
  MoveUp,
  Quote,
  Strikethrough,
  Trash2,
  Underline as UnderlineIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { getCommand, isAvailable, runCommand, type CommandId } from '../commands.ts';
import { useCommandContext, useUI } from '../context.tsx';
import { formatShortcut } from '../hotkeys.ts';
import { ColorSwatch } from '../panels/inspector/fields.tsx';
import { usePatch } from '../panels/inspector/usePatch.ts';
import { useActiveTextEditor } from '../text/active-editor.tsx';
import {
  Bar,
  BarSeparator,
  BarToggleGroup,
  ToolbarButton,
  ToolbarToggle,
} from '../ui/ToolbarButton.tsx';

/**
 * The contextual bar — the row every other slide editor has and this one did
 * not.
 *
 * Rich text has been in the document since round 2, but the only way to make a
 * word bold was to know that ⌘B works inside a text box, which nobody does
 * unless they are told. Formatting that cannot be seen may as well not exist, so
 * it lives here, next to the caret.
 *
 * The bar changes with context rather than disappearing: text formatting while a
 * text box is open, quick actions while something is selected, and a sentence
 * explaining what to do when nothing is. A row that vanishes takes the toolbar's
 * height with it and makes the canvas jump every time you click away.
 */
export function FormatBar() {
  const { editor } = useActiveTextEditor();
  const selection = useUI((s) => s.selection);

  return (
    <Bar className="os-formatbar" aria-label="Formatting">
      {editor ? <TextControls /> : selection.length > 0 ? <ElementControls /> : <EmptyHint />}
    </Bar>
  );
}

function EmptyHint() {
  return (
    <span className="os-formatbar__hint">
      Click an element to format it · press T for a text box · press ? for shortcuts
    </span>
  );
}

// ---------------------------------------------------------------------------
// text
// ---------------------------------------------------------------------------

/** What the block menu offers, mapped onto the schema's heading levels. */
const BLOCKS = [
  { id: 'paragraph', label: 'Normal text' },
  { id: 'h1', label: 'Title' },
  { id: 'h2', label: 'Heading' },
  { id: 'h3', label: 'Subheading' },
  { id: 'h4', label: 'Small heading' },
] as const;

type BlockId = (typeof BLOCKS)[number]['id'];

interface MarkControl {
  id: string;
  label: string;
  /** TipTap owns these bindings; they are shown so people discover them. */
  shortcut?: string;
  icon: typeof Bold;
}

const MARKS: MarkControl[] = [
  { id: 'bold', label: 'Bold', shortcut: 'mod+b', icon: Bold },
  { id: 'italic', label: 'Italic', shortcut: 'mod+i', icon: Italic },
  { id: 'underline', label: 'Underline', shortcut: 'mod+u', icon: UnderlineIcon },
  { id: 'strike', label: 'Strikethrough', icon: Strikethrough },
  { id: 'code', label: 'Inline code', icon: Code },
];

const ALIGNMENTS = [
  { id: 'left', label: 'Align left', icon: AlignLeft },
  { id: 'center', label: 'Align centre', icon: AlignCenter },
  { id: 'right', label: 'Align right', icon: AlignRight },
] as const;

function TextControls() {
  // `version` is read so the bar re-renders as the caret moves: which marks are
  // on is a property of the selection, not of React state.
  const { editor, version } = useActiveTextEditor();
  void version;
  if (!editor) return null;

  const blockOf = (): BlockId => {
    for (const level of [1, 2, 3, 4] as const) {
      if (editor.isActive('heading', { level })) return `h${level}` as BlockId;
    }
    return 'paragraph';
  };
  const currentBlock = blockOf();

  const setBlock = (id: BlockId): void => {
    const chain = editor.chain().focus();
    if (id === 'paragraph') chain.setParagraph().run();
    else chain.setHeading({ level: Number(id.slice(1)) as 1 | 2 | 3 | 4 }).run();
  };

  const activeMarks = MARKS.filter((mark) => editor.isActive(mark.id)).map((mark) => mark.id);
  const activeAlignment = ALIGNMENTS.find((option) => editor.isActive({ textAlign: option.id }))?.id;

  return (
    <>
      <Dropdown.Root>
        <Dropdown.Trigger asChild>
          <button type="button" className="os-formatbar__block">
            {BLOCKS.find((block) => block.id === currentBlock)?.label}
            <ChevronDown size={13} />
          </button>
        </Dropdown.Trigger>
        <Dropdown.Portal>
          <Dropdown.Content className="os-menu" sideOffset={6} align="start">
            {BLOCKS.map((block) => (
              <Dropdown.Item
                key={block.id}
                className="os-menu__item"
                data-active={block.id === currentBlock ? '' : undefined}
                onSelect={() => setBlock(block.id)}
              >
                <span>{block.label}</span>
              </Dropdown.Item>
            ))}
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>

      <BarSeparator className="os-formatbar__separator" />

      <BarToggleGroup
        type="multiple"
        className="os-formatbar__group"
        value={activeMarks}
        // Radix reports the whole new set; the one entry that differs is the
        // mark the user just clicked.
        onValueChange={(next: string[]) => {
          const changed = symmetricDifference(activeMarks, next);
          if (changed) editor.chain().focus().toggleMark(changed).run();
        }}
      >
        {MARKS.map(({ id, label, shortcut, icon: Icon }) => (
          <ToolbarToggle
            key={id}
            value={id}
            label={label}
            shortcut={shortcut}
            active={activeMarks.includes(id)}
          >
            <Icon size={14} />
          </ToolbarToggle>
        ))}
      </BarToggleGroup>

      <LinkButton />

      <BarSeparator className="os-formatbar__separator" />

      <BarToggleGroup
        type="single"
        className="os-formatbar__group"
        value={activeAlignment ?? ''}
        onValueChange={(next: string) => {
          if (next) editor.chain().focus().setTextAlign(next).run();
        }}
      >
        {ALIGNMENTS.map(({ id, label, icon: Icon }) => (
          <ToolbarToggle key={id} value={id} label={label} active={activeAlignment === id}>
            <Icon size={14} />
          </ToolbarToggle>
        ))}
      </BarToggleGroup>

      <BarSeparator className="os-formatbar__separator" />

      <ToolbarButton
        label="Bulleted list"
        active={editor.isActive('bulletList')}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List size={14} />
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list"
        active={editor.isActive('orderedList')}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered size={14} />
      </ToolbarButton>
      <ToolbarButton
        label="Quote"
        active={editor.isActive('blockquote')}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <Quote size={14} />
      </ToolbarButton>

      <span className="os-formatbar__spacer" />
      <span className="os-formatbar__hint">{formatShortcut('mod+k')} to link · Esc to finish editing</span>
    </>
  );
}

function symmetricDifference(before: string[], after: string[]): string | undefined {
  return after.find((id) => !before.includes(id)) ?? before.find((id) => !after.includes(id));
}

/**
 * Links need a value, so this is a small popover rather than a toggle. It opens
 * pre-filled with the current link, which is what makes editing one possible.
 */
function LinkButton() {
  const { editor } = useActiveTextEditor();
  const [href, setHref] = useState('');
  const [open, setOpen] = useState(false);

  /*
   * ⌘K, from inside the text box.
   *
   * The editor's own keyboard handler never sees it — a focused text box owns
   * every key — so the shortcut is bound where the caret is. Without it the
   * only way to make a link is to notice a small chain icon in the bar.
   */
  useEffect(() => {
    if (!editor) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      setHref((editor.getAttributes('link').href as string | undefined) ?? '');
      setOpen(true);
    };
    const dom = editor.view.dom;
    dom.addEventListener('keydown', onKeyDown);
    return () => dom.removeEventListener('keydown', onKeyDown);
  }, [editor]);

  if (!editor) return null;

  const apply = (): void => {
    const value = href.trim();
    if (value) editor.chain().focus().setMark('link', { href: value }).run();
    else editor.chain().focus().unsetMark('link').run();
    setOpen(false);
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setHref((editor.getAttributes('link').href as string | undefined) ?? '');
      }}
    >
      <Popover.Trigger asChild>
        <ToolbarButton label="Link" shortcut="mod+k" active={editor.isActive('link')}>
          <Link2 size={14} />
        </ToolbarButton>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="os-popover" sideOffset={6}>
          <form
            className="os-color__row"
            onSubmit={(event) => {
              event.preventDefault();
              apply();
            }}
          >
            <input
              className="os-input"
              autoFocus
              placeholder="https://…"
              value={href}
              onChange={(event) => setHref(event.target.value)}
            />
            <button type="submit" className="os-button--primary">
              Apply
            </button>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

// ---------------------------------------------------------------------------
// elements
// ---------------------------------------------------------------------------

/** Types whose fill is worth a swatch here rather than a trip to the panel. */
const FILLABLE: ElementType[] = ['shape', 'text', 'code'];

const ALIGN_COMMANDS: [CommandId, string][] = [
  ['alignLeft', 'Align left'],
  ['alignCenter', 'Align centre'],
  ['alignRight', 'Align right'],
  ['alignTop', 'Align top'],
  ['alignMiddle', 'Align middle'],
  ['alignBottom', 'Align bottom'],
  ['distributeHorizontally', 'Distribute horizontally'],
  ['distributeVertically', 'Distribute vertically'],
];

function ElementControls() {
  const context = useCommandContext();
  const { primary, elements, patchStyle } = usePatch();

  return (
    <>
      <span className="os-formatbar__label">
        {elements.length === 1 ? primary?.type : `${elements.length} selected`}
      </span>

      {primary && FILLABLE.includes(primary.type) && (
        <>
          <BarSeparator className="os-formatbar__separator" />
          <span className="os-formatbar__pair">
            Fill
            <ColorSwatch
              label="Fill"
              value={primary.style.fill}
              onChange={(value) => patchStyle({ fill: value }, 'formatbar:fill')}
            />
          </span>
          <span className="os-formatbar__pair">
            Text
            <ColorSwatch
              label="Text colour"
              value={primary.style.color}
              onChange={(value) => patchStyle({ color: value }, 'formatbar:color')}
            />
          </span>
        </>
      )}

      <BarSeparator className="os-formatbar__separator" />

      <Dropdown.Root>
        <Dropdown.Trigger asChild>
          <button type="button">
            <AlignLeft size={14} /> Align <ChevronDown size={13} />
          </button>
        </Dropdown.Trigger>
        <Dropdown.Portal>
          <Dropdown.Content className="os-menu" sideOffset={6} align="start">
            {ALIGN_COMMANDS.map(([id, label]) => (
              <Dropdown.Item
                key={id}
                className="os-menu__item"
                data-disabled={isAvailable(getCommand(id), context) ? undefined : ''}
                onSelect={() => runCommand(id, context)}
              >
                <span>{label}</span>
              </Dropdown.Item>
            ))}
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>

      <CommandButton id="bringForward" label="Bring forward">
        <MoveUp size={14} />
      </CommandButton>
      <CommandButton id="sendBackward" label="Send backward">
        <MoveDown size={14} />
      </CommandButton>

      <BarSeparator className="os-formatbar__separator" />

      <CommandButton id="duplicate" label="Duplicate">
        <Copy size={14} />
      </CommandButton>
      <CommandButton id="delete" label="Delete">
        <Trash2 size={14} />
      </CommandButton>

      <span className="os-formatbar__spacer" />
      {primary?.type === 'text' && elements.length === 1 && (
        <span className="os-formatbar__hint">Press ↵ or double-click to edit the text</span>
      )}
    </>
  );
}

function CommandButton({
  id,
  label,
  children,
}: {
  id: CommandId;
  label: string;
  children: ReactNode;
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
