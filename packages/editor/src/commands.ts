import {
  addFragmentOps,
  alignOps,
  canGroup,
  canUngroup,
  distributeOps,
  duplicateOps,
  expandSelection,
  groupOps,
  nudgeOps,
  parseClipboard,
  pasteOps,
  removeFragmentOps,
  reorderOps,
  serializeSelection,
  ungroupOps,
  type AlignEdge,
  type DeckOp,
  type DeckStore,
  type DistributeAxis,
  type ZMove,
} from '@openslides/core';
import {
  createElement,
  createSlide,
  newId,
  type Deck,
  type Element,
  type ElementType,
  type Slide,
} from '@openslides/schema';
import type { EditorHost } from './context.tsx';
import type { UIStore } from './ui-state.ts';

/**
 * Every action the editor can perform, in one table.
 *
 * The keyboard handler, the context menu, the toolbar and the inspector all read
 * from here. Three call sites for "delete the selection" is exactly how a
 * context menu ends up behaving differently from the shortcut that claims to do
 * the same thing — so there is one definition, and `enabled` is asked rather
 * than guessed.
 */

export interface CommandContext {
  deck: Deck;
  slide: Slide | undefined;
  selection: string[];
  store: DeckStore;
  ui: UIStore;
  /**
   * The document may be read but not changed — someone with view access to a
   * shared deck. Enforced once, in `runCommand`, rather than in each of the
   * commands below.
   */
  readOnly?: boolean;
  /** What the surrounding application offers. See `EditorHost`. */
  host?: EditorHost;
}

export interface Command {
  label: string;
  /** react-hotkeys-hook syntax; `mod` is ⌘ on macOS and Ctrl elsewhere. */
  shortcut?: string;
  group: 'edit' | 'arrange' | 'slide' | 'effects' | 'view';
  enabled(context: CommandContext): boolean;
  run(context: CommandContext): void;
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function apply(context: CommandContext, ops: DeckOp[]): void {
  if (ops.length > 0) context.store.apply(ops);
}

function hasSelection(context: CommandContext): boolean {
  return context.selection.length > 0 && context.slide !== undefined;
}

function selectedElements(context: CommandContext): Element[] {
  const { slide, selection } = context;
  if (!slide) return [];
  return slide.elements.filter((el) => selection.includes(el.id));
}

function slideIndex(context: CommandContext): number {
  const id = context.slide?.id ?? context.ui.getState().currentSlideId;
  return Math.max(0, context.deck.slides.findIndex((slide) => slide.id === id));
}

const CASCADE_STEP = 24;

/**
 * Where a newly inserted element lands: the middle of the canvas, stepped down
 * and right if something is already sitting exactly there. Without the cascade,
 * inserting twice buries the first element under the second with no visible
 * clue that two exist.
 */
function placed(element: Element, deck: Deck, slide: Slide): Element {
  let x = Math.round((deck.meta.width - element.w) / 2);
  let y = Math.round((deck.meta.height - element.h) / 2);

  while (slide.elements.some((other) => other.x === x && other.y === y)) {
    x += CASCADE_STEP;
    y += CASCADE_STEP;
  }

  return { ...element, x, y } as Element;
}

function alignCommand(edge: AlignEdge, label: string): Command {
  return {
    label,
    group: 'arrange',
    enabled: hasSelection,
    run: (context) => {
      if (!context.slide) return;
      apply(context, alignOps(context.slide, context.selection, edge, context.deck.meta));
    },
  };
}

function distributeCommand(axis: DistributeAxis, label: string): Command {
  return {
    label,
    group: 'arrange',
    enabled: (context) => context.selection.length >= 3,
    run: (context) => {
      if (!context.slide) return;
      apply(context, distributeOps(context.slide, context.selection, axis));
    },
  };
}

function zOrderCommand(move: ZMove, label: string, shortcut?: string): Command {
  return {
    label,
    shortcut,
    group: 'arrange',
    enabled: hasSelection,
    run: (context) => {
      if (!context.slide) return;
      apply(context, reorderOps(context.slide, context.selection, move));
    },
  };
}

function nudgeCommand(dx: number, dy: number, label: string, shortcut: string): Command {
  return {
    label,
    shortcut,
    group: 'arrange',
    enabled: hasSelection,
    run: (context) => {
      if (!context.slide) return;
      apply(context, nudgeOps(context.slide, context.selection, dx, dy));
    },
  };
}

// ---------------------------------------------------------------------------
// the table
// ---------------------------------------------------------------------------

export const commands = {
  undo: {
    label: 'Undo',
    shortcut: 'mod+z',
    group: 'edit',
    enabled: (context) => context.store.canUndo(),
    run: (context) => context.store.undo(),
  },
  redo: {
    label: 'Redo',
    shortcut: 'mod+shift+z',
    group: 'edit',
    enabled: (context) => context.store.canRedo(),
    run: (context) => context.store.redo(),
  },

  delete: {
    label: 'Delete',
    shortcut: 'delete, backspace',
    group: 'edit',
    enabled: hasSelection,
    run: (context) => {
      const { slide } = context;
      if (!slide) return;
      const ids = expandSelection(slide, context.selection);
      apply(
        context,
        ids.map((elementId) => ({ kind: 'element.remove', slideId: slide.id, elementId })),
      );
      context.ui.getState().clearSelection();
    },
  },

  duplicate: {
    label: 'Duplicate',
    shortcut: 'mod+d',
    group: 'edit',
    enabled: hasSelection,
    run: (context) => {
      const { slide } = context;
      if (!slide) return;
      const { ops, elementIds } = duplicateOps(slide, context.selection);
      apply(context, ops);
      context.ui.getState().setSelection(elementIds);
    },
  },

  copy: {
    label: 'Copy',
    shortcut: 'mod+c',
    group: 'edit',
    enabled: hasSelection,
    run: (context) => {
      if (!context.slide) return;
      const payload = serializeSelection(context.slide, context.selection);
      context.ui.getState().setClipboard(payload);
      // Best effort: makes paste work in another tab. Denied permission is fine,
      // the in-memory clipboard still carries this session.
      void navigator.clipboard?.writeText?.(payload).catch(() => undefined);
    },
  },

  cut: {
    label: 'Cut',
    shortcut: 'mod+x',
    group: 'edit',
    enabled: hasSelection,
    run: (context) => {
      commands.copy.run(context);
      commands.delete.run(context);
    },
  },

  paste: {
    label: 'Paste',
    shortcut: 'mod+v',
    group: 'edit',
    enabled: (context) => context.ui.getState().clipboard !== null && context.slide !== undefined,
    run: (context) => {
      const { slide } = context;
      const payload = context.ui.getState().clipboard;
      if (!slide || !payload) return;
      pasteInto(context, slide, payload);
    },
  },

  selectAll: {
    label: 'Select all',
    shortcut: 'mod+a',
    group: 'edit',
    enabled: (context) => (context.slide?.elements.length ?? 0) > 0,
    run: (context) => {
      if (!context.slide) return;
      context.ui.getState().setSelection(context.slide.elements.filter((el) => !el.locked).map((el) => el.id));
    },
  },

  group: {
    label: 'Group',
    shortcut: 'mod+g',
    group: 'arrange',
    enabled: (context) => (context.slide ? canGroup(context.slide, context.selection) : false),
    run: (context) => {
      if (!context.slide) return;
      apply(context, groupOps(context.slide, context.selection));
      context.ui.getState().setSelection(expandSelection(context.slide, context.selection));
    },
  },
  ungroup: {
    label: 'Ungroup',
    shortcut: 'mod+shift+g',
    group: 'arrange',
    enabled: (context) => (context.slide ? canUngroup(context.slide, context.selection) : false),
    run: (context) => {
      if (!context.slide) return;
      apply(context, ungroupOps(context.slide, context.selection));
    },
  },

  lock: {
    label: 'Lock',
    group: 'arrange',
    enabled: (context) => selectedElements(context).some((el) => !el.locked),
    run: (context) => setLocked(context, true),
  },
  unlock: {
    label: 'Unlock',
    group: 'arrange',
    enabled: (context) => selectedElements(context).some((el) => el.locked),
    run: (context) => setLocked(context, false),
  },

  bringToFront: zOrderCommand('front', 'Bring to front', 'mod+shift+]'),
  sendToBack: zOrderCommand('back', 'Send to back', 'mod+shift+['),
  bringForward: zOrderCommand('forward', 'Bring forward', 'mod+]'),
  sendBackward: zOrderCommand('backward', 'Send backward', 'mod+['),

  alignLeft: alignCommand('left', 'Align left'),
  alignCenter: alignCommand('center', 'Align centre'),
  alignRight: alignCommand('right', 'Align right'),
  alignTop: alignCommand('top', 'Align top'),
  alignMiddle: alignCommand('middle', 'Align middle'),
  alignBottom: alignCommand('bottom', 'Align bottom'),
  distributeHorizontally: distributeCommand('horizontal', 'Distribute horizontally'),
  distributeVertically: distributeCommand('vertical', 'Distribute vertically'),

  nudgeLeft: nudgeCommand(-1, 0, 'Nudge left', 'left'),
  nudgeRight: nudgeCommand(1, 0, 'Nudge right', 'right'),
  nudgeUp: nudgeCommand(0, -1, 'Nudge up', 'up'),
  nudgeDown: nudgeCommand(0, 1, 'Nudge down', 'down'),
  nudgeLeftFar: nudgeCommand(-10, 0, 'Nudge left ×10', 'shift+left'),
  nudgeRightFar: nudgeCommand(10, 0, 'Nudge right ×10', 'shift+right'),
  nudgeUpFar: nudgeCommand(0, -10, 'Nudge up ×10', 'shift+up'),
  nudgeDownFar: nudgeCommand(0, 10, 'Nudge down ×10', 'shift+down'),

  addSlide: {
    label: 'New slide',
    shortcut: 'mod+enter',
    group: 'slide',
    enabled: () => true,
    run: (context) => {
      const slide = createSlide();
      apply(context, [{ kind: 'slide.insert', index: slideIndex(context) + 1, slide }]);
      context.ui.getState().setCurrentSlide(slide.id);
    },
  },
  duplicateSlide: {
    label: 'Duplicate slide',
    group: 'slide',
    enabled: (context) => context.slide !== undefined,
    run: (context) => {
      const { slide } = context;
      if (!slide) return;

      // Fresh ids throughout — sharing element identity with the original would
      // make the two copies move together. `pasteOps` also remaps group ids.
      const { id: _originalId, elements: _originalElements, ...rest } = slide;
      const copy = createSlide({
        ...rest,
        id: newId('sl'),
        elements: pasteOps(slide, slide.elements, { x: 0, y: 0 }).ops.flatMap((op) =>
          op.kind === 'element.insert' ? [op.element] : [],
        ),
      });
      apply(context, [{ kind: 'slide.insert', index: slideIndex(context) + 1, slide: copy }]);
      context.ui.getState().setCurrentSlide(copy.id);
    },
  },
  deleteSlide: {
    label: 'Delete slide',
    group: 'slide',
    enabled: (context) => context.deck.slides.length > 1,
    run: (context) => {
      const { slide } = context;
      if (!slide || context.deck.slides.length <= 1) return;
      const index = slideIndex(context);
      apply(context, [{ kind: 'slide.remove', slideId: slide.id }]);
      const next = context.deck.slides[index + 1] ?? context.deck.slides[index - 1];
      if (next) context.ui.getState().setCurrentSlide(next.id);
    },
  },
  nextSlide: {
    label: 'Next slide',
    shortcut: 'pagedown',
    group: 'slide',
    enabled: (context) => slideIndex(context) < context.deck.slides.length - 1,
    run: (context) => goToSlide(context, slideIndex(context) + 1),
  },
  previousSlide: {
    label: 'Previous slide',
    shortcut: 'pageup',
    group: 'slide',
    enabled: (context) => slideIndex(context) > 0,
    run: (context) => goToSlide(context, slideIndex(context) - 1),
  },

  present: {
    label: 'Present',
    // F5 is what a decade of slide software has trained; ⌘⇧↵ is what fingers
    // that never leave the keyboard reach for.
    shortcut: 'f5, mod+shift+enter',
    // `view`, so a reader can present a deck somebody shared with them.
    group: 'view',
    enabled: (context) => Boolean(context.host?.present) && context.slide !== undefined,
    run: (context) => {
      if (context.slide) context.host?.present?.(context.slide.id);
    },
  },

  shortcuts: {
    label: 'Keyboard shortcuts',
    // Three spellings of one key: browsers disagree about whether `?` arrives
    // with a shift modifier, and on some layouts it is not reachable at all.
    shortcut: '?, shift+?, mod+/',
    group: 'view',
    enabled: () => true,
    run: (context) => {
      const ui = context.ui.getState();
      ui.setShortcutsOpen(!ui.shortcutsOpen);
    },
  },

  addFragment: {
    label: 'Add to fragments',
    group: 'effects',
    enabled: (context) => selectedElements(context).some((el) => !el.fragment),
    run: (context) => {
      if (!context.slide) return;
      apply(context, addFragmentOps(context.slide, context.selection));
    },
  },
  removeFragment: {
    label: 'Remove from fragments',
    group: 'effects',
    enabled: (context) => selectedElements(context).some((el) => el.fragment),
    run: (context) => {
      if (!context.slide) return;
      apply(context, removeFragmentOps(context.slide, context.selection));
    },
  },
} satisfies Record<string, Command>;

export type CommandId = keyof typeof commands;

/**
 * `satisfies` above keeps the key names exact, which is what makes `CommandId` a
 * closed union — but it also keeps each entry's literal type, so an entry
 * without a shortcut has no `shortcut` property at all. Everything that reads a
 * command generically goes through here instead.
 */
export function getCommand(id: CommandId): Command {
  return commands[id];
}

export function commandEntries(): [CommandId, Command][] {
  return Object.entries(commands) as [CommandId, Command][];
}

export function runCommand(id: CommandId, context: CommandContext): void {
  const command = getCommand(id);
  if (!isAvailable(command, context)) return;
  command.run(context);
}

/**
 * Whether a command may run at all — its own `enabled`, and, on a read-only
 * document, whether it changes anything.
 *
 * One gate rather than a `readOnly` check inside forty commands: a command
 * added later is refused by default, which is the direction a permission check
 * should fail in. `view` commands — zoom, panels, the shortcut sheet — are
 * about looking at the document, so they stay available.
 */
export function isAvailable(command: Command, context: CommandContext): boolean {
  if (context.readOnly && command.group !== 'view') return false;
  return command.enabled(context);
}

// ---------------------------------------------------------------------------
// insertion is parameterised, so it is a function rather than a table entry
// ---------------------------------------------------------------------------

export function insertElement(
  context: CommandContext,
  type: ElementType,
  init: Partial<Element> = {},
): void {
  if (context.readOnly) return;
  const { slide } = context;
  if (!slide) return;

  const element = placed(createElement(type, init as never), context.deck, slide);
  context.store.apply([{ kind: 'element.insert', slideId: slide.id, element }]);
  context.ui.getState().setSelection([element.id]);
}

export function pasteInto(context: CommandContext, slide: Slide, payload: string): void {
  const elements = parseClipboard(payload);
  if (!elements || elements.length === 0) return;

  const { ops, elementIds } = pasteOps(slide, elements);
  context.store.apply(ops);
  context.ui.getState().setSelection(elementIds);
}

function setLocked(context: CommandContext, locked: boolean): void {
  const { slide } = context;
  if (!slide) return;
  context.store.apply(
    expandSelection(slide, context.selection).map((elementId) => ({
      kind: 'element.patch',
      slideId: slide.id,
      elementId,
      patch: { locked },
    })),
  );
}

function goToSlide(context: CommandContext, index: number): void {
  const slide = context.deck.slides[index];
  if (slide) context.ui.getState().setCurrentSlide(slide.id);
}
