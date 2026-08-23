/**
 * The wire format between the measuring frame and the importer.
 *
 * The frame runs a stranger's code on an opaque origin and can hand back only
 * structured-cloneable data, which is a constraint worth leaning into: this is
 * plain JSON describing what the browser computed, and *nothing* about what
 * openslides should do with it. Every decision happens in `classify.ts`, in
 * ordinary TypeScript, against recorded copies of this type — which is what
 * makes the mapping testable without a browser.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The computed properties the classifier is allowed to look at. */
export interface Computed {
  display: string;
  position: string;
  visibility: string;
  opacity: string;
  color: string;
  backgroundColor: string;
  backgroundImage: string;
  backgroundPosition: string;
  backgroundSize: string;
  backgroundRepeat: string;
  fontFamily: string;
  fontSize: string;
  fontStyle: string;
  fontWeight: string;
  lineHeight: string;
  letterSpacing: string;
  textAlign: string;
  textDecorationLine: string;
  direction: string;
  writingMode: string;
  transform: string;
  objectFit: string;
  alignItems: string;
  justifyContent: string;
  flexDirection: string;
  verticalAlign: string;
  zIndex: string;
  borderRadius: string;
  boxShadow: string;
  overflowY: string;
}

export interface MeasuredNode {
  tag: string;
  /** `class` verbatim, for the report and for debugging — never for decisions. */
  className: string;
  /** Border box, already normalised to logical coordinates in the slide. */
  rect: Rect;
  /** Content box, which is what a text element should occupy. */
  contentRect: Rect;
  /** `getClientRects().length` — 1 means the box is a real box. */
  clientRects: number;
  /** Pre-transform border box, for recovering rotation. */
  offsetW: number;
  offsetH: number;
  scrollH: number;
  clientH: number;
  /** Product of every ancestor's opacity up to the slide. */
  effectiveOpacity: number;
  computed: Computed;
  /** Present only on `<img>`. */
  src?: string;
  alt?: string;
  naturalW?: number;
  naturalH?: number;
  /** Serialised subtree, for text. */
  innerHTML: string;
  /** Plain text content, for deciding whether there is anything to keep. */
  text: string;
  /** True when the subtree holds an `<img>`, `<svg>`, `<canvas>` or `<video>`. */
  hasMedia: boolean;
  children: MeasuredNode[];
}

/** A `::before` / `::after` that paints something. */
export interface MeasuredPseudo {
  which: 'before' | 'after';
  content: string;
  rect: Rect;
  computed: Pick<Computed, 'color' | 'fontFamily' | 'fontSize' | 'fontWeight' | 'textAlign' | 'lineHeight'>;
}

export interface MeasuredSlide {
  index: number;
  className: string;
  /** `data-*` on the section, which is where decks keep per-slide intent. */
  dataset: Record<string, string>;
  /** The slide's own painted background, if any. */
  computed: Pick<
    Computed,
    'backgroundColor' | 'backgroundImage' | 'backgroundPosition' | 'backgroundSize' | 'backgroundRepeat'
  >;
  pseudo: MeasuredPseudo[];
  children: MeasuredNode[];
}

export interface Measurement {
  title: string;
  /** What reveal was configured with, when it can be read. */
  width: number;
  height: number;
  /** The deck's KaTeX preamble, where reveal exposes one. */
  macros: Record<string, string> | null;
  slides: MeasuredSlide[];
  /** Non-fatal things the probe noticed. */
  warnings: string[];
}
