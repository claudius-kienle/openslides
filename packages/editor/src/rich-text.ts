/**
 * Formatting a run of text, rather than the box it sits in.
 *
 * The toolbar used to do one thing: write an inline style onto the object. That
 * makes "bold" mean "bold everything in this box", and it makes the toolbar
 * itself lie — it read the object's `style` attribute, which on an imported deck
 * is empty, so a 40px Inter heading reported itself as 24px Arial.
 *
 * Both halves are fixed here by asking the *rendered* text what it looks like,
 * and by sending commands at the selection when there is one. `execCommand` is
 * deprecated and is still the only thing every browser implements for editing a
 * range inside `contenteditable`; `styleWithCSS` keeps its output to `<span
 * style>`, which is markup the deck sanitizer already allows through.
 */

export interface FormatState {
  /** A caret is open in an object, so commands can reach the text itself. */
  editing: boolean;
  /** The selection covers something. A bare caret formats the whole box. */
  ranged: boolean;
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string;
  backgroundColor: string;
  textAlign: string;
}

/** Style changes as the toolbar names them, keyed by CSS property. */
export type FormatChanges = Record<string, string | number>;

const STAGE_OBJECT = '.os-authored-stage [data-os-id]';

/**
 * The last selection seen inside a slide object.
 *
 * A font menu or a colour input takes focus when it is used, which collapses
 * the selection it was meant to act on. Buttons avoid that by refusing focus;
 * form controls cannot, so the range is remembered and put back.
 */
let remembered: Range | null = null;

export function rememberSelection(): void {
  const range = liveRange();
  if (range) remembered = range.cloneRange();
}

/** What the toolbar should show: the text under the caret, or the selected box. */
export function readFormatState(fallback: HTMLElement | null): FormatState | null {
  const range = liveRange();
  const element = range ? elementOf(range.startContainer) : null;

  if (element) return measure(element, { editing: true, ranged: !range!.collapsed });
  return fallback ? measure(fallback, { editing: false, ranged: false }) : null;
}

/**
 * Applies the change to the selected text, or reports that there was none to
 * apply it to and the caller should format the whole object instead.
 */
export function applyToSelection(changes: FormatChanges): boolean {
  const target = restoreSelection();
  if (!target) return false;

  // Without this the commands emit `<font>` tags, which the deck sanitizer
  // drops on the way into the document — the formatting would vanish on save.
  document.execCommand('styleWithCSS', false, 'true');

  for (const [property, value] of Object.entries(changes)) {
    switch (property) {
      case 'fontWeight': document.execCommand('bold'); break;
      case 'fontStyle': document.execCommand('italic'); break;
      case 'textDecoration': document.execCommand('underline'); break;
      case 'color': document.execCommand('foreColor', false, String(value)); break;
      case 'backgroundColor': document.execCommand('hiliteColor', false, String(value)); break;
      case 'fontFamily': document.execCommand('fontName', false, String(value)); break;
      case 'textAlign': document.execCommand(ALIGN[String(value)] ?? 'justifyLeft'); break;
      case 'fontSize': applyFontSize(target, Number(value)); break;
      default: return false;
    }
  }
  return true;
}

const ALIGN: Record<string, string> = {
  left: 'justifyLeft',
  center: 'justifyCenter',
  right: 'justifyRight',
  justify: 'justifyFull',
};

/**
 * Font size, the long way round.
 *
 * `execCommand('fontSize')` only speaks the seven legacy HTML sizes. Asking for
 * the largest and then rewriting exactly what that produced is how every editor
 * of this shape gets a pixel size onto a range, because the browser has already
 * done the hard part: splitting partially covered nodes.
 */
function applyFontSize(host: HTMLElement, size: number): void {
  const LARGEST = '7';
  document.execCommand('fontSize', false, LARGEST);

  for (const marked of host.querySelectorAll<HTMLElement>('font[size="7"], [style*="xxx-large"]')) {
    const element = marked.tagName === 'FONT' ? replaceWithSpan(marked) : marked;
    element.style.fontSize = `${size}px`;
  }
}

function replaceWithSpan(font: HTMLElement): HTMLElement {
  const span = document.createElement('span');
  span.append(...font.childNodes);
  font.replaceWith(span);
  return span;
}

/**
 * Puts the caret back where it was and returns the object it is in.
 *
 * `null` means there is nothing to format — no caret in a slide object, or one
 * that has since been collapsed to nothing by a click on the toolbar.
 */
function restoreSelection(): HTMLElement | null {
  const live = liveRange();
  if (live && !live.collapsed) return elementOf(live.startContainer)?.closest<HTMLElement>(STAGE_OBJECT) ?? null;

  if (!remembered || remembered.collapsed) return null;
  const host = elementOf(remembered.startContainer)?.closest<HTMLElement>(STAGE_OBJECT);
  if (!host?.isConnected || !host.isContentEditable) return null;

  host.focus({ preventScroll: true });
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(remembered);
  return host;
}

/** The current selection, but only while it is inside an object being edited. */
function liveRange(): Range | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  return elementOf(range.startContainer) ? range : null;
}

function elementOf(node: Node | null): HTMLElement | null {
  const element = node?.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement | null);
  if (!element?.isContentEditable) return null;
  return element.closest(STAGE_OBJECT) ? element : null;
}

function measure(element: HTMLElement, { editing, ranged }: { editing: boolean; ranged: boolean }): FormatState {
  const style = getComputedStyle(element);
  return {
    editing,
    ranged,
    fontFamily: firstFont(style.fontFamily),
    fontSize: Math.round(Number.parseFloat(style.fontSize)) || 24,
    // A range can hold both; the browser answers for the whole of it.
    bold: editing ? queryState('bold') : Number.parseInt(style.fontWeight, 10) >= 600,
    italic: editing ? queryState('italic') : style.fontStyle === 'italic',
    underline: editing ? queryState('underline') : style.textDecorationLine.includes('underline'),
    color: toHex(style.color, '#202124'),
    backgroundColor: toHex(style.backgroundColor, '#ffffff'),
    textAlign: style.textAlign === 'start' ? 'left' : style.textAlign,
  };
}

function queryState(command: string): boolean {
  try {
    return document.queryCommandState(command);
  } catch {
    return false;
  }
}

/** `Inter, "Helvetica Neue", sans-serif` is a stack; the menu names one font. */
export function firstFont(family: string): string {
  return (family.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, '');
}

/** `rgb(32, 33, 36)` as `#202124`, since a colour input speaks only hex. */
function toHex(value: string, fallback: string): string {
  const parts = value.match(/\d+(\.\d+)?/g);
  if (!parts || parts.length < 3) return fallback;
  // Fully transparent is "no colour", not black.
  if (parts.length > 3 && Number(parts[3]) === 0) return fallback;
  return `#${parts.slice(0, 3).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`;
}
