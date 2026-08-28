import {
  createBlankSlide,
  createObjectFromHtml,
  findObject,
  findSlide,
  newId,
  reconcileAuthoredHtml,
  replaceObjectHtml,
  replaceSlideHtml,
  sanitizeDeckHtml,
  setSpeakerNotes,
  slideElements,
  speakerNotes,
} from '@openslides/document';
import type { CollaborativeDeck } from '@openslides/store-yjs';
import type { PeerUser } from '@openslides/core';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Italic, PaintBucket, Underline } from 'lucide-react';
import Moveable from 'react-moveable';
import Selecto from 'react-selecto';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import * as Y from 'yjs';
import { ColorField, ColorSwatch, NumberField, Row, SelectField, ToggleField } from './InspectorFields.tsx';
import { applyToSelection, firstFont, readFormatState, rememberSelection, type FormatState } from './rich-text.ts';
import './html-editor.css';
import './controls.css';

export interface HtmlDeckEditorProps {
  store: CollaborativeDeck;
  readOnly?: boolean;
  onPresent?(slideId: string): void;
  onCurrentSlideChange?(slideId: string): void;
  uploadImage?(file: File): Promise<{ src: string; width: number; height: number }>;
  user?: PeerUser | null;
}

type InsertKind = 'text' | 'image' | 'shape' | 'code' | 'iframe' | 'video';

export function HtmlDeckEditor({
  store,
  readOnly = false,
  onPresent,
  onCurrentSlideChange,
  uploadImage,
  user,
}: HtmlDeckEditorProps) {
  const snapshot = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const slides = slideElements(store.doc);
  const [currentId, setCurrentId] = useState(() => slides[0]?.getAttribute('data-os-slide-id') ?? '');
  const current = findSlide(store.doc, currentId) ?? slides[0];
  const [selection, setSelection] = useState<string[]>([]);
  const selectedObjects = current ? selection.map((id) => findObject(current, id)).filter((value): value is Y.XmlElement => Boolean(value)) : [];
  const format = useFormatState(selection, snapshot.revision);
  const [zoom, setZoom] = useState(0.72);
  const [formatOpen, setFormatOpen] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [developerMode, setDeveloperMode] = useState(false);
  const [sourceDraft, setSourceDraft] = useState('');
  const [sourceBase, setSourceBase] = useState('');
  const [sourceError, setSourceError] = useState('');
  const viewportRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useDeckTheme(snapshot.themeCss);
  useEffect(() => {
    if (!current && slides[0]) setCurrentId(slides[0].getAttribute('data-os-slide-id') ?? '');
  }, [current, slides]);
  useEffect(() => { if (currentId) onCurrentSlideChange?.(currentId); }, [currentId, onCurrentSlideChange]);
  useEffect(() => {
    if (!user) return;
    store.presence?.setLocalPresence({ user, slideId: currentId || null, selection });
  }, [currentId, selection, store.presence, user]);
  useEffect(() => setSelection((ids) => ids.filter((id) => current && findObject(current, id))), [current, snapshot.revision]);

  const selectSlide = useCallback((id: string) => {
    setCurrentId(id);
    setSelection([]);
  }, []);

  const transact = useCallback((change: () => void, coalesceKey?: string) => {
    if (!readOnly) store.transact(change, { coalesceKey });
  }, [readOnly, store]);

  /**
   * Formats the selected text if there is any, and the whole object otherwise —
   * which is what selecting a box without opening it means.
   */
  const formatSelection = (changes: Record<string, string | number>, key: string) => {
    if (readOnly) return;
    if (applyToSelection(changes)) return;
    if (!selectedObjects.length) return;
    transact(() => selectedObjects.forEach((object) => patchInlineStyle(object, changes)), `format:${key}`);
  };

  const insert = useCallback((kind: InsertKind) => {
    if (!current || readOnly) return;
    if (kind === 'image' && uploadImage) {
      fileRef.current?.click();
      return;
    }
    const object = createObjectFromHtml(templateFor(kind));
    transact(() => current.insert(current.length, [object]));
    setSelection([object.getAttribute('data-os-id')!]);
  }, [current, readOnly, transact, uploadImage]);

  const removeSelection = useCallback(() => {
    if (!current || selection.length === 0) return;
    transact(() => {
      const children = current.toArray();
      for (let index = children.length - 1; index >= 0; index -= 1) {
        const node = children[index];
        if (node instanceof Y.XmlElement && selection.includes(node.getAttribute('data-os-id') ?? '')) {
          current.delete(index, 1);
        }
      }
    });
    setSelection([]);
  }, [current, selection, transact]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return;
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        event.shiftKey ? store.redo() : store.undo();
      } else if (mod && event.key.toLowerCase() === 'm') {
        event.preventDefault();
        addSlide(store, slides.length, selectSlide);
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selection.length) {
        event.preventDefault();
        removeSelection();
      } else if (event.key === 'Escape') {
        setSelection([]);
      } else if (event.key === 'F5' && currentId) {
        event.preventDefault();
        onPresent?.(currentId);
      } else if (event.key.startsWith('Arrow') && current && selection.length) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
        const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
        transact(() => selection.forEach((id) => patchPosition(findObject(current, id), stageElement(id), dx, dy)));
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [current, currentId, onPresent, removeSelection, selectSlide, selection, slides.length, store, transact]);

  const openSource = () => {
    if (!current) return;
    const source = current.toString();
    setSourceDraft(source);
    setSourceBase(source);
    setSourceError('');
    setSourceOpen(true);
  };

  const saveSource = () => {
    if (!current) return;
    if (current.toString() !== sourceBase) {
      setSourceError('This slide changed while the source editor was open. Copy your draft or reload it.');
      return;
    }
    try {
      transact(() => replaceSlideHtml(store.doc, currentId, sourceDraft));
      setSourceOpen(false);
    } catch (cause) {
      setSourceError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  return (
    <div className="os-html-editor">
      <div className="os-menu-row" role="menubar">
        <ConnectionBadge store={store} />
        <Menu label="File"><button onClick={() => onPresent?.(currentId)}>Present</button></Menu>
        <Menu label="Edit">
          <button disabled={!store.canUndo()} onClick={() => store.undo()}>Undo</button>
          <button disabled={!store.canRedo()} onClick={() => store.redo()}>Redo</button>
          <button disabled={!selection.length} onClick={removeSelection}>Delete</button>
        </Menu>
        <Menu label="View">
          <button onClick={() => setZoom((value) => Math.min(2, value + 0.1))}>Zoom in</button>
          <button onClick={() => setZoom((value) => Math.max(0.2, value - 0.1))}>Zoom out</button>
          <button onClick={() => setFormatOpen((value) => !value)}>Format options</button>
        </Menu>
        <Menu label="Insert">
          {(['text', 'image', 'shape', 'code', 'iframe', 'video'] as InsertKind[]).map((kind) =>
            <button key={kind} onClick={() => insert(kind)}>{capitalize(kind)}</button>)}
        </Menu>
        <Menu label="Slide">
          <button onClick={() => addSlide(store, slides.length, selectSlide)}>New slide</button>
          <button onClick={() => duplicateSlide(store, current, selectSlide)} disabled={!current}>Duplicate slide</button>
          <button onClick={() => removeSlide(store, currentId, selectSlide)} disabled={slides.length <= 1}>Delete slide</button>
        </Menu>
        <Menu label="Arrange">
          <button onClick={() => reorderObjects(store, current, selection, 1)}>Bring forward</button>
          <button onClick={() => reorderObjects(store, current, selection, -1)}>Send backward</button>
          <button onClick={() => groupObjects(store, current, selection)}>Group</button>
          <button onClick={() => groupObjects(store, current, selection, true)}>Ungroup</button>
        </Menu>
        <Menu label="Tools"><button onClick={() => setDeveloperMode((value) => !value)}>Developer mode</button></Menu>
        {developerMode && <button className="os-menu-developer" onClick={openSource}>Edit slide HTML</button>}
      </div>

      <div className="os-format-toolbar" role="toolbar" aria-label="Formatting">
        <button onClick={() => store.undo()} disabled={!store.canUndo()}>↶</button>
        <button onClick={() => store.redo()} disabled={!store.canRedo()}>↷</button>
        <select value={Math.round(zoom * 100)} onChange={(event) => setZoom(Number(event.target.value) / 100)}>
          {[25, 50, 75, 100, 125, 150, 200].map((value) => <option key={value}>{value}</option>)}
        </select>
        <span className="os-toolbar-separator" />
        <button onClick={() => insert('text')}>Text box</button>
        <button onClick={() => insert('image')}>Image</button>
        <button onClick={() => insert('shape')}>Shape</button>
        <span className="os-toolbar-separator" />
        <select aria-label="Font" disabled={!format || readOnly} value={format?.fontFamily ?? 'Arial'}
          onMouseDown={rememberSelection}
          onChange={(event) => formatSelection({ fontFamily: event.target.value }, 'font')}>
          {fontOptions(format?.fontFamily).map((font) => <option key={font}>{font}</option>)}
        </select>
        <input className="os-toolbar-number" aria-label="Font size" title="Font size" type="number" min="6" max="300"
          disabled={!format || readOnly} value={format?.fontSize ?? 24}
          onMouseDown={rememberSelection}
          onChange={(event) => formatSelection({ fontSize: Number(event.target.value) }, 'font-size')} />
        <button aria-label="Bold" title="Bold" className={format?.bold ? 'is-active' : ''} onMouseDown={keepCaret}
          disabled={!format || readOnly} onClick={() => formatSelection({ fontWeight: format?.bold ? '400' : '700' }, 'bold')}><Bold size={16} /></button>
        <button aria-label="Italic" className={format?.italic ? 'is-active' : ''} onMouseDown={keepCaret}
          disabled={!format || readOnly} onClick={() => formatSelection({ fontStyle: format?.italic ? 'normal' : 'italic' }, 'italic')}><Italic size={16} /></button>
        <button aria-label="Underline" className={format?.underline ? 'is-active' : ''} onMouseDown={keepCaret}
          disabled={!format || readOnly} onClick={() => formatSelection({ textDecoration: format?.underline ? 'none' : 'underline' }, 'underline')}><Underline size={16} /></button>
        <span className="os-toolbar-swatch" onMouseDown={rememberSelection}><span>A</span><ColorSwatch label="Text colour" value={format?.color ?? ''} fallback="#202124"
          disabled={!format || readOnly} onChange={(value) => formatSelection({ color: value }, 'color')} /></span>
        <span className="os-toolbar-swatch" onMouseDown={rememberSelection}><PaintBucket size={16} /><ColorSwatch label="Fill colour" value={format?.backgroundColor ?? ''} fallback="#ffffff"
          disabled={!format || readOnly} onChange={(value) => formatSelection({ backgroundColor: value }, 'background')} /></span>
        {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ['justify', AlignJustify]] as const).map(([alignment, Icon]) =>
          <button key={alignment} aria-label={`${capitalize(alignment)} align`} className={(format?.textAlign || 'left') === alignment ? 'is-active' : ''}
            onMouseDown={keepCaret}
            disabled={!format || readOnly} onClick={() => formatSelection({ textAlign: alignment }, 'align')}><Icon size={16} /></button>)}
        <span className="os-toolbar-spacer" />
        <button onClick={() => setFormatOpen((value) => !value)}>Format options</button>
      </div>

      <div className="os-workspace">
        <aside className="os-filmstrip" aria-label="Slides">
          {slides.map((slide, index) => {
            const id = slide.getAttribute('data-os-slide-id') ?? '';
            return (
              <button key={id} className={id === currentId ? 'is-current' : ''} onClick={() => selectSlide(id)}>
                <span className="os-slide-number">{index + 1}</span>
                <span className="os-thumbnail">
                  <span className="reveal">
                    <span className="slides" dangerouslySetInnerHTML={{ __html: sanitizeDeckHtml(slide.toString()) }} />
                  </span>
                </span>
              </button>
            );
          })}
        </aside>

        <main className="os-canvas-column">
          <div className="os-canvas-viewport" ref={viewportRef} onPointerDown={(event) => {
            if (event.target === event.currentTarget) setSelection([]);
          }}>
            {current && (
              <HtmlStage
                key={currentId}
                html={sanitizeDeckHtml(current.toString())}
                width={snapshot.width}
                height={snapshot.height}
                zoom={zoom}
                selected={selection}
                readOnly={readOnly}
                slide={current}
                store={store}
                onSelect={setSelection}
              />
            )}
          </div>
          {current && <Notes slide={current} store={store} readOnly={readOnly} revision={snapshot.revision} />}
        </main>

        {formatOpen && <FormatOptions slide={current} selection={selection} store={store} readOnly={readOnly} />}
      </div>

      <input ref={fileRef} type="file" accept="image/*" hidden onChange={async (event) => {
        const file = event.target.files?.[0];
        if (!file || !uploadImage || !current) return;
        const image = await uploadImage(file);
        const object = createObjectFromHtml(templateFor('image', image));
        transact(() => current.insert(current.length, [object]));
        setSelection([object.getAttribute('data-os-id')!]);
        event.target.value = '';
      }} />

      {sourceOpen && (
        <div className="os-source-backdrop" role="dialog" aria-modal="true" aria-label="Edit slide HTML">
          <div className="os-source-dialog">
            <h2>Edit slide HTML</h2>
            <textarea value={sourceDraft} onChange={(event) => setSourceDraft(event.target.value)} spellCheck={false} />
            {sourceError && <p className="os-source-error">{sourceError}</p>}
            <footer><button onClick={() => setSourceOpen(false)}>Cancel</button><button onClick={saveSource}>Save</button></footer>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The deck's own stylesheet, mounted while the editor is open.
 *
 * An imported deck keeps its whole appearance — geometry included — in that
 * stylesheet, and its selectors are written against reveal's `.reveal .slides
 * section` shape. So the stage and the filmstrip wear those class names and the
 * CSS goes in the document head, exactly as the presentation engine mounts it;
 * without this the editor shows the markup unstyled and every box is in the
 * wrong place.
 */
function useDeckTheme(css: string): void {
  useEffect(() => {
    const style = document.createElement('style');
    style.dataset.openslidesDeck = 'editor';
    style.textContent = css;
    document.head.append(style);
    return () => style.remove();
  }, [css]);
}

/**
 * Keeps the caret where it is while a toolbar button is pressed.
 *
 * Taking focus would collapse the selection the button is about to format —
 * "bold this sentence" would arrive with nothing selected.
 */
function keepCaret(event: React.MouseEvent): void {
  event.preventDefault();
}

/** The menu names one font; whatever the deck actually uses is added to it. */
function fontOptions(current: string | undefined): string[] {
  const fonts = ['Arial', 'Inter', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana'];
  const named = current ? firstFont(current) : '';
  return named && !fonts.includes(named) ? [named, ...fonts] : fonts;
}

/**
 * What the toolbar is looking at, kept in step with the caret.
 *
 * `selectionchange` is the only event that fires when the caret moves for any
 * of the reasons it moves — clicking, arrow keys, typing over a selection — and
 * the toolbar has to follow all of them or it goes back to describing something
 * the person is no longer editing.
 */
function useFormatState(selection: string[], revision: string): FormatState | null {
  const [state, setState] = useState<FormatState | null>(null);
  const first = selection[0];

  useEffect(() => {
    const read = () => setState(readFormatState(first ? stageElement(first) : null));
    read();
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, [first, revision]);

  return state;
}

/**
 * What a click cannot open a caret in.
 *
 * The rule used to be the opposite — only `.os-text`, the class this editor puts
 * on the boxes it makes — which left every heading and bullet list of an
 * imported deck uneditable, since a deck written by hand has no idea about that
 * class. Anything that is not a picture, a drawing or an embed is text.
 */
const NOT_TEXT = 'img, svg, video, iframe, canvas, object, embed';

/**
 * How far the pointer may travel between press and release and still count as a
 * click. A hand on a trackpad is never perfectly still.
 */
const CLICK_SLOP = 3;

function travelled(from: { x: number; y: number } | null, event: { clientX: number; clientY: number }): boolean {
  if (!from) return false;
  return Math.abs(event.clientX - from.x) > CLICK_SLOP || Math.abs(event.clientY - from.y) > CLICK_SLOP;
}

/**
 * Puts a caret in an object and writes back what was typed.
 *
 * The object is only written back if it actually changed: `replaceObjectHtml`
 * deletes the object and inserts a new one, so committing an unchanged box on
 * every click would fill the undo stack with nothing, and hand collaborators a
 * different element each time somebody clicked.
 */
function beginTextEdit(
  object: HTMLElement,
  clientX: number,
  clientY: number,
  slide: Y.XmlElement,
  store: CollaborativeDeck,
): void {
  object.contentEditable = 'true';
  placeCaret(object, clientX, clientY);

  const before = withoutEditing(object);
  const finish = (event: FocusEvent) => {
    // Reaching for the toolbar is not leaving the text. A colour picker holds
    // focus for as long as it is open, and the caret has to still be in the
    // sentence it was in when it closes.
    if (staysInEditor(event.relatedTarget)) return;
    object.removeEventListener('blur', finish);
    object.removeAttribute('contenteditable');
    const after = object.outerHTML;
    if (after === before) return;
    store.transact(() => replaceObjectHtml(slide, object.dataset.osId!, after));
  };
  object.addEventListener('blur', finish);
}

/** Chrome that formats what is being edited, rather than replacing it. */
const EDITOR_CHROME = '.os-format-toolbar, .os-menu-row, .os-color-popover, .os-format-options';

function staysInEditor(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(EDITOR_CHROME) !== null;
}

/** The object's markup as it will be read back, without the editing flag on it. */
function withoutEditing(object: HTMLElement): string {
  const clone = object.cloneNode(true) as HTMLElement;
  clone.removeAttribute('contenteditable');
  return clone.outerHTML;
}

/**
 * Opens the caret where the click landed.
 *
 * `focus()` alone puts it at the very start of the box, which on a slide-sized
 * paragraph is nowhere near what was clicked.
 */
function placeCaret(element: HTMLElement, clientX: number, clientY: number): void {
  element.focus({ preventScroll: true });
  const range = caretRangeAt(clientX, clientY);
  if (!range || !element.contains(range.startContainer)) return;
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function caretRangeAt(clientX: number, clientY: number): Range | null {
  const owner = document as Document & {
    caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?(x: number, y: number): Range | null;
  };
  const position = owner.caretPositionFromPoint?.(clientX, clientY);
  if (position) {
    const range = document.createRange();
    range.setStart(position.offsetNode, position.offset);
    range.collapse(true);
    return range;
  }
  // Safari, and Chrome before `caretPositionFromPoint`.
  return owner.caretRangeFromPoint?.(clientX, clientY) ?? null;
}

function HtmlStage({ html, width, height, zoom, selected, readOnly, slide, store, onSelect }: {
  html: string; width: number; height: number; zoom: number; selected: string[]; readOnly: boolean;
  slide: Y.XmlElement; store: CollaborativeDeck; onSelect(ids: string[]): void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const starts = useRef(new Map<string, Geometry>());
  const pressedAt = useRef<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    reconcileAuthoredHtml(host, html);
    const section = host.querySelector(':scope > section') as HTMLElement | null;
    setStage(section);
  }, [html]);

  const targets = useMemo(() => selected.map((id) => stage?.querySelector(`[data-os-id="${CSS.escape(id)}"]`))
    .filter((node): node is HTMLElement => node instanceof HTMLElement), [selected, stage, html]);

  const begin = () => {
    starts.current.clear();
    for (const target of targets) starts.current.set(target.dataset.osId!, renderedGeometry(target));
  };
  const preview = (target: HTMLElement | SVGElement, values: Partial<{ left: number; top: number; width: number; height: number; rotate: number }>) => {
    for (const [property, value] of Object.entries(values)) {
      const unit = property === 'rotate' ? 'deg' : 'px';
      target.style.setProperty(camelToKebab(property), `${value}${unit}`);
    }
  };
  const commit = (changed: Array<HTMLElement | SVGElement>, key: string) => {
    const edits: Array<[Y.XmlElement, Record<string, string | number>]> = [];

    for (const target of changed) {
      const element = target as HTMLElement;
      const id = element.dataset.osId;
      const object = id ? findObject(slide, id) : undefined;
      if (!object || !id) continue;

      // Where the gesture started, not zero: an imported deck is placed by its
      // stylesheet and its objects carry no inline geometry at all.
      const start = starts.current.get(id) ?? renderedGeometry(element);
      const style = element.style;
      const moved: Record<string, number> = {};
      for (const [property, value] of Object.entries({
        left: px(style.left, start.left),
        top: px(style.top, start.top),
        width: px(style.width, start.width),
        height: px(style.height, start.height),
        rotate: px(style.rotate, start.rotate),
      })) {
        if (value !== start[property as keyof Geometry]) moved[property] = value;
      }

      // A click is not a gesture. Moveable ends a drag that never moved, and
      // committing that would write the stylesheet's geometry into the document
      // as though a person had chosen it.
      if (Object.keys(moved).length === 0) continue;
      // Dragging something the stylesheet left in the flow has to take it out,
      // or `left` and `top` mean nothing and the object refuses to move.
      edits.push([object, start.position === 'static' ? { ...moved, position: 'absolute' } : moved]);
    }

    if (edits.length === 0) return;
    store.transact(() => {
      for (const [object, changes] of edits) patchInlineStyle(object, changes);
    }, { coalesceKey: key });
  };

  return (
    <div className="os-stage-scale" style={{ width: width * zoom, height: height * zoom }}>
      <div className="os-stage-reveal reveal">
        <div
          ref={hostRef}
          className="os-authored-stage slides"
          style={{ width, height, transform: `scale(${zoom})` }}
          onPointerDown={(event) => { pressedAt.current = { x: event.clientX, y: event.clientY }; }}
          onClick={(event) => {
            if (readOnly) return;
            const object = (event.target as Element).closest<HTMLElement>('[data-os-id]');
            if (!object || object.matches(NOT_TEXT)) return;
            // The click that ends a drag is not an invitation to type in what
            // was just moved.
            if (travelled(pressedAt.current, event)) return;
            if (object.isContentEditable) return;
            beginTextEdit(object, event.clientX, event.clientY, slide, store);
          }}
        />
      </div>
      {stage && (
        <>
          <Selecto
            container={hostRef.current}
            dragContainer={hostRef.current}
            selectableTargets={['[data-os-id]']}
            selectByClick
            selectFromInside={false}
            continueSelect={false}
            onSelect={(event) => onSelect(event.selected.map((node) => (node as HTMLElement).dataset.osId!).filter(Boolean))}
          />
          <Moveable
            target={readOnly ? [] : targets.length === 1 ? targets[0] : targets}
            draggable resizable rotatable snappable origin={false} zoom={1 / Math.max(zoom, 0.05)}
            onDragStart={begin}
            onDrag={(event) => {
              const id = (event.target as HTMLElement).dataset.osId!;
              const start = starts.current.get(id)!;
              preview(event.target, { left: start.left + (event.beforeTranslate[0] ?? 0), top: start.top + (event.beforeTranslate[1] ?? 0) });
            }}
            onDragEnd={(event) => commit([event.target], `drag:${(event.target as HTMLElement).dataset.osId}`)}
            onDragGroupStart={begin}
            onDragGroup={(event) => event.events.forEach((item) => {
              const id = (item.target as HTMLElement).dataset.osId!;
              const start = starts.current.get(id)!;
              preview(item.target, { left: start.left + (item.beforeTranslate[0] ?? 0), top: start.top + (item.beforeTranslate[1] ?? 0) });
            })}
            onDragGroupEnd={(event) => commit(event.events.map((item) => item.target), 'drag:group')}
            onResizeStart={begin}
            onResize={(event) => {
              const id = (event.target as HTMLElement).dataset.osId!;
              const start = starts.current.get(id)!;
              preview(event.target, {
                left: start.left + (event.drag.beforeTranslate[0] ?? 0),
                top: start.top + (event.drag.beforeTranslate[1] ?? 0),
                width: event.width,
                height: event.height,
              });
            }}
            onResizeEnd={(event) => commit([event.target], `resize:${(event.target as HTMLElement).dataset.osId}`)}
            onRotateStart={begin}
            onRotate={(event) => preview(event.target, { rotate: event.rotation })}
            onRotateEnd={(event) => commit([event.target], `rotate:${(event.target as HTMLElement).dataset.osId}`)}
          />
        </>
      )}
    </div>
  );
}

function Notes({ slide, store, readOnly, revision }: { slide: Y.XmlElement; store: CollaborativeDeck; readOnly: boolean; revision: string }) {
  const [value, setValue] = useState(() => speakerNotes(slide));
  useEffect(() => setValue(speakerNotes(slide)), [slide, revision]);
  return <textarea className="os-speaker-notes" aria-label="Speaker notes" placeholder="Click to add speaker notes" value={value}
    readOnly={readOnly} onChange={(event) => { setValue(event.target.value); store.transact(() => setSpeakerNotes(slide, event.target.value), { coalesceKey: 'notes' }); }} />;
}

function FormatOptions({ slide, selection, store, readOnly }: { slide?: Y.XmlElement; selection: string[]; store: CollaborativeDeck; readOnly: boolean }) {
  const object = slide && selection.length === 1 ? findObject(slide, selection[0]!) : undefined;
  const style = parseStyle(object?.getAttribute('style') ?? '');
  const write = (property: string, value: string | number) => object && store.transact(
    () => patchInlineStyle(object, { [property]: value }), { coalesceKey: `format:${property}` },
  );
  const number = (label: string, property: string, fallback: number, options: { min?: number; max?: number; step?: number; suffix?: string } = {}) =>
    <NumberField label={label} disabled={!object || readOnly} value={parseFloat(style.getPropertyValue(property)) || fallback}
      {...options} onChange={(value) => write(property, value)} />;
  const color = (label: string, property: string, fallback: string) => <ColorField label={label} disabled={!object || readOnly}
    value={style.getPropertyValue(property)} fallback={fallback} onChange={(value) => write(property, value)} />;
  const slideStyle = parseStyle(slide?.getAttribute('style') ?? '');
  const writeSlide = (property: string, value: string) => slide && store.transact(
    () => patchInlineStyle(slide, { [property]: value }), { coalesceKey: `slide:${property}` },
  );
  return <aside className="os-format-options">
    <h2>Format options</h2>
    {object ? <>
      <section><h3>Size &amp; position</h3>
        <Row>{number('X', 'left', 0)}{number('Y', 'top', 0)}</Row>
        <Row>{number('W', 'width', 100, { min: 1 })}{number('H', 'height', 100, { min: 1 })}</Row>
        <Row>{number('Rotate', 'rotate', 0, { suffix: '°' })}{number('Opacity', 'opacity', 1, { min: 0, max: 1, step: .05 })}</Row>
      </section>
      <section><h3>Text</h3>
        <SelectField label="Font" disabled={readOnly} value={style.fontFamily || 'Arial'} onChange={(value) => write('fontFamily', value)}
          options={['Arial', 'Inter', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana'].map((value) => ({ value, label: value }))} />
        {number('Size', 'fontSize', 24, { min: 6, max: 300 })}
        {color('Colour', 'color', '#202124')}
        <SelectField label="Alignment" disabled={readOnly} value={style.textAlign || 'left'} onChange={(value) => write('textAlign', value)} options={[
          { value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }, { value: 'right', label: 'Right' }, { value: 'justify', label: 'Justify' },
        ]} />
        {number('Line height', 'lineHeight', 1.2, { min: .5, max: 5, step: .1 })}
      </section>
      <section><h3>Appearance</h3>
        {color('Background', 'backgroundColor', '#ffffff')}{color('Border', 'borderColor', '#000000')}
        <Row>{number('Border', 'borderWidth', 0, { min: 0 })}{number('Radius', 'borderRadius', 0, { min: 0 })}</Row>
        {number('Padding', 'padding', 0, { min: 0 })}
        <SelectField label="Border" disabled={readOnly} value={style.borderStyle || 'solid'} onChange={(value) => write('borderStyle', value)} options={[
          { value: 'none', label: 'None' }, { value: 'solid', label: 'Solid' }, { value: 'dashed', label: 'Dashed' }, { value: 'dotted', label: 'Dotted' },
        ]} />
      </section>
    </> : <p className="os-format-hint">Select one object to edit its size, text, and appearance.</p>}
    {slide && <section><h3>Slide</h3>
      <ColorField label="Background" disabled={readOnly} value={slideStyle.backgroundColor} fallback="#ffffff" onChange={(value) => writeSlide('backgroundColor', value)} />
      <SelectField label="Transition" disabled={readOnly} value={slide.getAttribute('data-transition') ?? 'none'}
        onChange={(value) => store.transact(() => slide.setAttribute('data-transition', value))}
        options={['none', 'fade', 'slide', 'convex', 'concave', 'zoom'].map((value) => ({ value, label: capitalize(value) }))} />
      <ToggleField label="Auto animate" disabled={readOnly} value={slide.hasAttribute('data-auto-animate')}
        onChange={(checked) => store.transact(() => checked ? slide.setAttribute('data-auto-animate', '') : slide.removeAttribute('data-auto-animate'))} />
    </section>}
  </aside>;
}

function Menu({ label, children }: { label: string; children: React.ReactNode }) {
  return <details className="os-menu"><summary>{label}</summary><div>{children}</div></details>;
}

function ConnectionBadge({ store }: { store: CollaborativeDeck }) {
  const presence = store.presence;
  const status = useSyncExternalStore(
    presence?.subscribe ?? (() => () => undefined),
    () => presence?.status() ?? 'offline',
    () => 'offline',
  );
  return <span className="os-presence" data-status={status}>{status === 'connected' ? 'Saved' : status}</span>;
}

function addSlide(store: CollaborativeDeck, index: number, select: (id: string) => void) {
  const id = newId('slide');
  store.transact(() => store.slides.insert(index, [createBlankSlide(id)]));
  select(id);
}

function duplicateSlide(store: CollaborativeDeck, slide: Y.XmlElement | undefined, select: (id: string) => void) {
  if (!slide) return;
  const slides = slideElements(store.doc);
  const index = slides.indexOf(slide);
  const copy = slide.clone();
  const id = newId('slide');
  copy.setAttribute('data-os-slide-id', id);
  store.transact(() => store.slides.insert(index + 1, [copy]));
  select(id);
}

function removeSlide(store: CollaborativeDeck, id: string, select: (id: string) => void) {
  const slides = slideElements(store.doc);
  const index = slides.findIndex((slide) => slide.getAttribute('data-os-slide-id') === id);
  if (index < 0 || slides.length <= 1) return;
  store.transact(() => store.slides.delete(index, 1));
  select(slides[Math.max(0, index - 1)]?.getAttribute('data-os-slide-id') ?? '');
}

function reorderObjects(store: CollaborativeDeck, slide: Y.XmlElement | undefined, ids: string[], direction: 1 | -1) {
  if (!slide || ids.length !== 1) return;
  const children = slide.toArray();
  const from = children.findIndex((node) => node instanceof Y.XmlElement && node.getAttribute('data-os-id') === ids[0]);
  const to = Math.max(0, Math.min(children.length - 1, from + direction));
  if (from < 0 || from === to) return;
  const copy = (children[from] as Y.XmlElement).clone();
  store.transact(() => { slide.delete(from, 1); slide.insert(to, [copy]); });
}

function groupObjects(store: CollaborativeDeck, slide: Y.XmlElement | undefined, ids: string[], ungroup = false) {
  if (!slide || (!ungroup && ids.length < 2)) return;
  const group = ungroup ? undefined : newId('group');
  store.transact(() => ids.forEach((id) => {
    const object = findObject(slide, id);
    if (!object) return;
    if (group) object.setAttribute('data-os-group', group);
    else object.removeAttribute('data-os-group');
  }));
}

function templateFor(kind: InsertKind, image?: { src: string; width: number; height: number }): string {
  const id = newId('object');
  const base = `data-os-id="${id}" style="position:absolute;left:440px;top:260px;width:400px;height:200px;rotate:0deg"`;
  if (kind === 'text') return `<div ${base} class="os-text"><p>Text</p></div>`;
  if (kind === 'image') return `<img ${base} src="${image?.src ?? ''}" alt="" style="position:absolute;left:440px;top:160px;width:${image?.width ?? 400}px;height:${image?.height ?? 400}px;object-fit:contain">`;
  if (kind === 'shape') return `<svg ${base} viewBox="0 0 100 100"><rect x="1" y="1" width="98" height="98" rx="4" fill="#4285f4"/></svg>`;
  if (kind === 'code') return `<pre ${base}><code data-line-numbers>const answer = 42;</code></pre>`;
  if (kind === 'iframe') return `<iframe ${base} src="https://example.com" title="Embedded content"></iframe>`;
  return `<video ${base} controls></video>`;
}

function parseStyle(value: string): CSSStyleDeclaration {
  const element = document.createElement('div');
  element.setAttribute('style', value);
  return element.style;
}

interface Geometry {
  left: number;
  top: number;
  width: number;
  height: number;
  rotate: number;
  /** `static` means the stylesheet left it in the flow, where `left` does nothing. */
  position: string;
}

/**
 * Where an object is on the stage right now.
 *
 * Only a deck this editor made keeps its geometry in a `style` attribute. An
 * imported one is placed entirely by its stylesheet — no `left`, no `top` — so
 * the question is put to the rendered element rather than to the attribute,
 * which would answer zero and send the object to the corner.
 */
function renderedGeometry(element: HTMLElement): Geometry {
  const style = getComputedStyle(element);
  return {
    left: px(style.left, element.offsetLeft),
    top: px(style.top, element.offsetTop),
    width: element.offsetWidth,
    height: element.offsetHeight,
    rotate: px(style.rotate, 0),
    position: style.position,
  };
}

/** A CSS length as a number — `fallback` for `auto`, `''` and the rest, but not for `0px`. */
function px(value: string, fallback: number): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function patchInlineStyle(object: Y.XmlElement | undefined, changes: Record<string, string | number>): void {
  if (!object) return;
  const style = parseStyle(object.getAttribute('style') ?? '');
  for (const [property, raw] of Object.entries(changes)) {
    const value = typeof raw === 'number' ? `${raw}${property === 'opacity' || property === 'lineHeight' || property === 'zIndex' ? '' : property === 'rotate' ? 'deg' : 'px'}` : raw;
    style.setProperty(camelToKebab(property), value);
  }
  object.setAttribute('style', style.cssText);
}

function patchPosition(object: Y.XmlElement | undefined, element: HTMLElement | null, dx: number, dy: number): void {
  if (!object) return;
  const style = parseStyle(object.getAttribute('style') ?? '');
  const start = element
    ? renderedGeometry(element)
    : { left: px(style.left, 0), top: px(style.top, 0), position: style.position || 'absolute' };
  patchInlineStyle(object, {
    left: start.left + dx,
    top: start.top + dy,
    ...(start.position === 'static' ? { position: 'absolute' } : null),
  });
}

/** The object as it is drawn, for a gesture that only has its id. */
function stageElement(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.os-authored-stage [data-os-id="${CSS.escape(id)}"]`);
}

function camelToKebab(value: string): string { return value.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`); }
function capitalize(value: string): string { return value[0]!.toUpperCase() + value.slice(1); }
function isTyping(target: EventTarget | null): boolean { return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)); }
