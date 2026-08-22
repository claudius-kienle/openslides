import type { Element, ElementOfType, ElementType, Slide, Deck, DeckMeta } from './deck.ts';
import { DEFAULT_META } from './deck.ts';
import { newId } from './ids.ts';

/**
 * Factories for the canonical form of every document node.
 *
 * The zod schemas deliberately carry no `.default()`: they validate documents
 * that are already complete. Filling in defaults is this module's job, so there
 * is exactly one place that decides what a new element looks like.
 */

const elementDefaults = {
  rotation: 0,
  opacity: 1,
  locked: false,
  style: {},
} as const;

/** Anything may be overridden, including the id — fixtures need stable ones. */
type ElementInit<T extends ElementType> = Partial<Omit<ElementOfType<T>, 'type'>>;

const typeDefaults: { [T in ElementType]: () => Omit<ElementOfType<T>, keyof typeof elementDefaults | 'id'> } = {
  text: () => ({
    type: 'text',
    x: 240,
    y: 300,
    w: 800,
    h: 120,
    html: '<p>Text</p>',
  }),
  image: () => ({
    type: 'image',
    x: 440,
    y: 160,
    w: 400,
    h: 400,
    src: '',
    fit: 'contain',
  }),
  shape: () => ({
    type: 'shape',
    x: 500,
    y: 260,
    w: 280,
    h: 200,
    shape: 'rect',
  }),
  code: () => ({
    type: 'code',
    x: 240,
    y: 200,
    w: 800,
    h: 320,
    code: '',
    language: 'ts',
  }),
  iframe: () => ({
    type: 'iframe',
    x: 240,
    y: 160,
    w: 800,
    h: 450,
    src: '',
  }),
  video: () => ({
    type: 'video',
    x: 240,
    y: 160,
    w: 800,
    h: 450,
    src: '',
    controls: true,
  }),
};

export function createElement<T extends ElementType>(type: T, init: ElementInit<T> = {}): ElementOfType<T> {
  return {
    id: newId('el'),
    ...elementDefaults,
    ...typeDefaults[type](),
    ...init,
  } as ElementOfType<T>;
}

export function createSlide(init: Partial<Slide> = {}): Slide {
  return {
    id: newId('sl'),
    elements: [],
    notes: '',
    children: [],
    ...init,
  };
}

/** A deck with one blank slide — where authoring starts. */
export function createEmptyDeck(title = 'Untitled deck'): Deck {
  return createDeck({ meta: { title } });
}

export function createDeck(init: { meta?: Partial<DeckMeta>; slides?: Slide[] } = {}): Deck {
  return {
    meta: { ...DEFAULT_META, ...init.meta },
    slides: init.slides ?? [createSlide()],
  };
}

/** Narrowing helper used by the type registries. */
export function isElementOfType<T extends ElementType>(el: Element, type: T): el is ElementOfType<T> {
  return el.type === type;
}
