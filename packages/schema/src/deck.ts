import { z } from 'zod';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, SCHEMA_VERSION } from './constants.ts';

/**
 * The canonical deck document, as plain JSON.
 *
 * This is the *view* of the document that every consumer works with — the
 * editor, the renderer, the export worker. The CRDT (currently Yjs) stores an
 * isomorphic structure and materialises it into these types; nothing outside
 * `@openslides/store-yjs` may know that Yjs exists.
 *
 * All geometry is in logical pixels (see `LOGICAL_WIDTH` / `LOGICAL_HEIGHT`).
 * Never store percentages or viewport units.
 */

// ---------------------------------------------------------------------------
// primitives
// ---------------------------------------------------------------------------

export const TRANSITIONS = ['none', 'fade', 'slide', 'convex', 'concave', 'zoom'] as const;
export const TransitionSchema = z.enum(TRANSITIONS);
export type Transition = z.infer<typeof TransitionSchema>;

/** reveal.js fragment effect classes. */
export const FRAGMENT_EFFECTS = [
  'fade-in',
  'fade-out',
  'fade-up',
  'fade-down',
  'fade-left',
  'fade-right',
  'fade-in-then-out',
  'fade-in-then-semi-out',
  'grow',
  'shrink',
  'strike',
  'highlight-red',
  'highlight-green',
  'highlight-blue',
] as const;
export const FragmentEffectSchema = z.enum(FRAGMENT_EFFECTS);
export type FragmentEffect = z.infer<typeof FragmentEffectSchema>;

export const FragmentSchema = z.object({
  /** reveal's `data-fragment-index`; ties elements into one reveal step. */
  index: z.number().int().min(0),
  effect: FragmentEffectSchema,
});
export type Fragment = z.infer<typeof FragmentSchema>;

export const AlignSchema = z.enum(['left', 'center', 'right', 'justify']);
export const VAlignSchema = z.enum(['top', 'middle', 'bottom']);

/**
 * Presentational properties. Intentionally a flat bag of optional values: it is
 * the unit of collaborative merging (two users editing `fill` and `fontSize`
 * must not conflict) and the input to `elementInnerStyle` in `@openslides/render`.
 */
export const StyleSchema = z.object({
  fill: z.string().optional(),
  stroke: z.string().optional(),
  strokeWidth: z.number().optional(),
  radius: z.number().optional(),
  shadow: z.string().optional(),
  padding: z.number().optional(),

  color: z.string().optional(),
  fontFamily: z.string().optional(),
  fontSize: z.number().optional(),
  fontWeight: z.union([z.number(), z.string()]).optional(),
  fontStyle: z.enum(['normal', 'italic']).optional(),
  lineHeight: z.number().optional(),
  letterSpacing: z.number().optional(),
  align: AlignSchema.optional(),
  valign: VAlignSchema.optional(),
});
export type Style = z.infer<typeof StyleSchema>;

// ---------------------------------------------------------------------------
// elements
// ---------------------------------------------------------------------------

export const ELEMENT_TYPES = ['text', 'image', 'shape', 'code', 'iframe', 'video'] as const;
export const ElementTypeSchema = z.enum(ELEMENT_TYPES);
export type ElementType = z.infer<typeof ElementTypeSchema>;

const elementBase = {
  id: z.string(),
  /** top-left corner, logical px */
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
  /** degrees, clockwise, about the element's centre */
  rotation: z.number(),
  opacity: z.number().min(0).max(1),
  locked: z.boolean(),
  fragment: FragmentSchema.optional(),
  /** matched across slides to drive reveal's `data-auto-animate` */
  autoAnimateId: z.string().optional(),
  /**
   * Shared by every member of a group. Deliberately flat rather than a tree:
   * selecting one member selects them all and transforms apply to each, while
   * geometry, z-order, hit testing and the render plan stay unaware that groups
   * exist at all.
   */
  groupId: z.string().optional(),
  style: StyleSchema,
};

export const SHAPE_KINDS = ['rect', 'ellipse', 'triangle', 'line', 'arrow'] as const;
export const ShapeKindSchema = z.enum(SHAPE_KINDS);
export type ShapeKind = z.infer<typeof ShapeKindSchema>;

export const TextElementSchema = z.object({
  ...elementBase,
  type: z.literal('text'),
  /**
   * Rich text as HTML. In the Yjs document this is backed by a `Y.XmlFragment`
   * so it merges per character; the plain-JSON view is always serialised HTML.
   * Mutate it through `DeckStore.textHandle()`, never through an op.
   */
  html: z.string(),
});
export type TextElement = z.infer<typeof TextElementSchema>;

export const ImageElementSchema = z.object({
  ...elementBase,
  type: z.literal('image'),
  src: z.string(),
  alt: z.string().optional(),
  fit: z.enum(['cover', 'contain', 'fill']),
});
export type ImageElement = z.infer<typeof ImageElementSchema>;

export const ShapeElementSchema = z.object({
  ...elementBase,
  type: z.literal('shape'),
  shape: ShapeKindSchema,
});
export type ShapeElement = z.infer<typeof ShapeElementSchema>;

export const CodeElementSchema = z.object({
  ...elementBase,
  type: z.literal('code'),
  code: z.string(),
  language: z.string(),
  lineNumbers: z.boolean().optional(),
});
export type CodeElement = z.infer<typeof CodeElementSchema>;

export const IframeElementSchema = z.object({
  ...elementBase,
  type: z.literal('iframe'),
  src: z.string(),
  allow: z.string().optional(),
});
export type IframeElement = z.infer<typeof IframeElementSchema>;

export const VideoElementSchema = z.object({
  ...elementBase,
  type: z.literal('video'),
  src: z.string(),
  poster: z.string().optional(),
  autoplay: z.boolean().optional(),
  loop: z.boolean().optional(),
  muted: z.boolean().optional(),
  controls: z.boolean().optional(),
});
export type VideoElement = z.infer<typeof VideoElementSchema>;

export const ElementSchema = z.discriminatedUnion('type', [
  TextElementSchema,
  ImageElementSchema,
  ShapeElementSchema,
  CodeElementSchema,
  IframeElementSchema,
  VideoElementSchema,
]);
export type Element = z.infer<typeof ElementSchema>;

/** The element of a given type — `ElementOfType<'image'> === ImageElement`. */
export type ElementOfType<T extends ElementType> = Extract<Element, { type: T }>;

// ---------------------------------------------------------------------------
// slides
// ---------------------------------------------------------------------------

/** More than this is a theme doing something the importer should not follow. */
const MAX_BACKGROUND_LAYERS = 16;

/**
 * A background image's URL, as it will be written into `url("…")`.
 *
 * Quotes and backslashes would end the string early, and a newline would end
 * the declaration; nothing legitimate contains any of them, so refusing them
 * outright is both the simplest rule and the safest one.
 */
const BackgroundUrlSchema = z
  .string()
  .max(4096)
  .refine((value) => !/["'\\\r\n]/.test(value), 'a background URL cannot contain quotes or newlines');

/** A keyword-and-length value: `cover`, `180px auto`, `right 30px bottom 20px`. */
const BackgroundValueSchema = z
  .string()
  .max(200)
  .refine((value) => /^[\w\s.,%+\-()/]*$/.test(value), 'not a background keyword or length');

export const BackgroundSchema = z.discriminatedUnion('type', [
  /**
   * Painted nothing, deliberately.
   *
   * Distinct from having no background at all, which means "whatever the deck's
   * master says": a title slide that wants none of the theme's furniture has to
   * be able to say so, and leaving the field out would give it the furniture
   * back.
   */
  z.object({ type: z.literal('none') }),
  z.object({ type: z.literal('color'), color: z.string() }),
  z.object({ type: z.literal('gradient'), gradient: z.string() }),
  z.object({
    type: z.literal('image'),
    src: z.string(),
    size: z.enum(['cover', 'contain']).optional(),
    position: z.string().optional(),
  }),
  z.object({
    type: z.literal('video'),
    src: z.string(),
    loop: z.boolean().optional(),
    muted: z.boolean().optional(),
  }),
  /**
   * A stack of images — which is what a slide master is.
   *
   * A theme draws its logos, rules and corner marks by layering backgrounds on
   * the slide, each with its own size and place. Collapsing that to the single
   * `image` case above turns a small corner wordmark into a full-bleed
   * watermark, so the stack is kept as a stack and both renderers paint it with
   * the same four comma-separated declarations.
   *
   * The parts are stored separately rather than as one CSS string: `src` is a
   * URL and the rest are keyword-and-length values, and each is checked for
   * what it is. A background is written into a `style` attribute, so this is
   * the boundary where a document stops being trusted.
   */
  z.object({
    type: z.literal('layers'),
    color: z.string().optional(),
    layers: z
      .array(
        z.object({
          src: BackgroundUrlSchema,
          size: BackgroundValueSchema.optional(),
          position: BackgroundValueSchema.optional(),
          repeat: BackgroundValueSchema.optional(),
        }),
      )
      .max(MAX_BACKGROUND_LAYERS),
  }),
]);
export type Background = z.infer<typeof BackgroundSchema>;

export interface Slide {
  id: string;
  /** array order is z-order: later elements paint on top */
  elements: Element[];
  notes: string;
  background?: Background;
  /** overrides the deck default */
  transition?: Transition;
  autoAnimate?: boolean;
  /**
   * Vertical stack beneath this slide (reveal's 2D grid). Present in the schema
   * from day one so the index arithmetic never has to be retrofitted, but only
   * ever empty until the flat case is solid.
   */
  children: Slide[];
}

export const SlideSchema: z.ZodType<Slide> = z.lazy(() =>
  z.object({
    id: z.string(),
    elements: z.array(ElementSchema),
    notes: z.string(),
    background: BackgroundSchema.optional(),
    transition: TransitionSchema.optional(),
    autoAnimate: z.boolean().optional(),
    children: z.array(SlideSchema),
  }),
);

// ---------------------------------------------------------------------------
// deck
// ---------------------------------------------------------------------------

export const DeckMetaSchema = z.object({
  version: z.literal(SCHEMA_VERSION),
  title: z.string(),
  theme: z.string(),
  transition: TransitionSchema,
  /** logical canvas size; reveal is configured with exactly these numbers */
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /**
   * The deck's private LaTeX preamble, expanded whenever one of its formulas is
   * drawn. It belongs to the document rather than to the product because an
   * author's shorthand travels with the deck that uses it — the alternative is
   * expanding macros on the way in, which silently rewrites what they wrote.
   *
   * Optional, so every document written before maths existed stays valid and
   * `version` does not move.
   */
  mathMacros: z.record(z.string(), z.string()).optional(),
  /**
   * What every slide is painted on unless it says otherwise — the deck's slide
   * master. A slide's own `background` wins, and `{ type: 'none' }` is how a
   * slide opts out of the master rather than inheriting it.
   *
   * Deck-level because that is what makes it a master: an imported deck of
   * seventy slides has one logo, and changing it should be one edit.
   */
  master: BackgroundSchema.optional(),
  /**
   * The deck's own stylesheet — what slides.com calls Custom CSS and reveal.js
   * calls a theme.
   *
   * It is scoped to `.os-stage` before it is mounted, in `packages/render`, so
   * that a deck cannot restyle the application around its own canvas. That
   * rescoping is a guarantee both renderers have to make identically, which is
   * why it lives beside them rather than at the point of import.
   */
  themeCss: z.string().max(256_000).optional(),
});
export type DeckMeta = z.infer<typeof DeckMetaSchema>;

export const DeckSchema = z.object({
  meta: DeckMetaSchema,
  slides: z.array(SlideSchema),
});
export type Deck = z.infer<typeof DeckSchema>;

export const DEFAULT_META: DeckMeta = {
  version: SCHEMA_VERSION,
  title: 'Untitled deck',
  theme: 'default',
  transition: 'slide',
  width: LOGICAL_WIDTH,
  height: LOGICAL_HEIGHT,
};
