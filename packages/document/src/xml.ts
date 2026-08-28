import * as Y from 'yjs';
import {
  DEFAULT_HTML_META,
  META_KEY,
  SLIDES_KEY,
  THEME_CSS_KEY,
  newId,
  type HtmlDeckMeta,
  type HtmlDeckSnapshot,
} from './model.ts';
import { sanitizeDeckHtml, sanitizeThemeCss } from './sanitize.ts';

export function slidesFragment(doc: Y.Doc): Y.XmlFragment {
  return doc.getXmlFragment(SLIDES_KEY);
}

export function metaMap(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap(META_KEY);
}

export function themeText(doc: Y.Doc): Y.Text {
  return doc.getText(THEME_CSS_KEY);
}

export function readMeta(doc: Y.Doc): HtmlDeckMeta {
  return { ...DEFAULT_HTML_META, ...(metaMap(doc).toJSON() as Partial<HtmlDeckMeta>) };
}

export function snapshotDocument(doc: Y.Doc): HtmlDeckSnapshot {
  const meta = readMeta(doc);
  const update = Y.encodeStateVector(doc);
  const revision = Array.from(update, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return {
    ...meta,
    themeCss: sanitizeThemeCss(themeText(doc).toString()),
    slidesHtml: sanitizeDeckHtml(slidesFragment(doc).toString()),
    revision,
  };
}

export function createBlankSlide(id: string): Y.XmlElement {
  const slide = new Y.XmlElement('section');
  slide.setAttribute('data-os-slide-id', id);
  return slide;
}

export function seedHtmlDocument(doc: Y.Doc, title = 'Untitled deck'): boolean {
  const slides = slidesFragment(doc);
  if (slides.length > 0) return false;
  doc.transact(() => {
    const meta = metaMap(doc);
    for (const [key, value] of Object.entries({ ...DEFAULT_HTML_META, title })) meta.set(key, value);
    slides.insert(0, [createBlankSlide(newId('slide'))]);
  }, 'seed');
  return true;
}

export function slideElements(doc: Y.Doc): Y.XmlElement[] {
  return slidesFragment(doc).toArray().filter((node): node is Y.XmlElement => node instanceof Y.XmlElement);
}

export function findSlide(doc: Y.Doc, id: string): Y.XmlElement | undefined {
  return slideElements(doc).find((slide) => slide.getAttribute('data-os-slide-id') === id);
}

export function editableObjects(slide: Y.XmlElement): Y.XmlElement[] {
  return slide.toArray().filter(
    (node): node is Y.XmlElement =>
      node instanceof Y.XmlElement && node.nodeName !== 'SECTION' &&
      !(node.nodeName === 'ASIDE' && (node.getAttribute('class') ?? '').split(/\s+/).includes('notes')),
  );
}

export function findObject(slide: Y.XmlElement, id: string): Y.XmlElement | undefined {
  return editableObjects(slide).find((object) => object.getAttribute('data-os-id') === id);
}

/** Browser-side HTML → collaborative XML, used by import, paste and Developer mode. */
export function parseSlideHtml(value: string): Y.XmlElement {
  const safe = sanitizeDeckHtml(value);
  const parsed = new DOMParser().parseFromString(safe, 'text/html');
  const source = parsed.body.querySelector('section');
  if (!source) throw new Error('slide HTML must contain one <section>');
  return domElementToY(source);
}

export function domElementToY(source: Element): Y.XmlElement {
  const target = new Y.XmlElement(source.tagName.toLowerCase());
  for (const attribute of source.attributes) target.setAttribute(attribute.name, attribute.value);
  const children: Array<Y.XmlElement | Y.XmlText> = [];
  for (const child of source.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) children.push(new Y.XmlText(child.textContent ?? ''));
    else if (child instanceof Element) children.push(domElementToY(child));
  }
  if (children.length > 0) target.insert(0, children);
  return target;
}

export function replaceSlideHtml(doc: Y.Doc, slideId: string, value: string): void {
  const slides = slidesFragment(doc);
  const index = slideElements(doc).findIndex((slide) => slide.getAttribute('data-os-slide-id') === slideId);
  if (index < 0) throw new Error('slide no longer exists');
  const replacement = parseSlideHtml(value);
  replacement.setAttribute('data-os-slide-id', slideId);
  slides.delete(index, 1);
  slides.insert(index, [replacement]);
}

export function createObjectFromHtml(value: string): Y.XmlElement {
  const safe = sanitizeDeckHtml(value);
  const parsed = new DOMParser().parseFromString(safe, 'text/html');
  const source = parsed.body.firstElementChild;
  if (!source) throw new Error('object HTML is empty');
  // A detached Y.XmlElement may be written to, but reading it (for example via
  // getAttribute) makes Yjs warn until the type has been integrated into a Doc.
  // Decide the id while the source is still an ordinary DOM element instead.
  if (!source.hasAttribute('data-os-id')) source.setAttribute('data-os-id', newId('object'));
  const object = domElementToY(source);
  return object;
}

export function replaceObjectHtml(slide: Y.XmlElement, objectId: string, value: string): void {
  const children = slide.toArray();
  const index = children.findIndex(
    (node) => node instanceof Y.XmlElement && node.getAttribute('data-os-id') === objectId,
  );
  if (index < 0) throw new Error('object no longer exists');
  const replacement = createObjectFromHtml(value);
  replacement.setAttribute('data-os-id', objectId);
  slide.delete(index, 1);
  slide.insert(index, [replacement]);
}

export function speakerNotes(slide: Y.XmlElement): string {
  const notes = slide.toArray().find(
    (node) => node instanceof Y.XmlElement && node.nodeName === 'ASIDE' &&
      (node.getAttribute('class') ?? '').split(/\s+/).includes('notes'),
  );
  return notes?.toString().replace(/^<aside[^>]*>|<\/aside>$/g, '') ?? '';
}

export function setSpeakerNotes(slide: Y.XmlElement, value: string): void {
  const children = slide.toArray();
  const index = children.findIndex(
    (node) => node instanceof Y.XmlElement && node.nodeName === 'ASIDE' &&
      (node.getAttribute('class') ?? '').split(/\s+/).includes('notes'),
  );
  const notes = new Y.XmlElement('aside');
  notes.setAttribute('class', 'notes');
  if (value) notes.insert(0, [new Y.XmlText(value)]);
  if (index >= 0) slide.delete(index, 1);
  slide.insert(slide.length, [notes]);
}
