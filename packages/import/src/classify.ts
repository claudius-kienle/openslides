import { escapeHtml, katexMathRenderer } from '@openslides/render';
import {
  createDeck,
  createElement,
  createSlide,
  type Background,
  type Deck,
  type Element,
  type Slide,
  type Style,
} from '@openslides/schema';
import {
  boxFor,
  fitFor,
  lineHeightRatio,
  overflowsVertically,
  round,
  rotationOf,
  styleFor,
} from './geometry.ts';
import type { MeasuredNode, MeasuredPseudo, MeasuredSlide, Measurement } from './measurement.ts';
import { Report } from './report.ts';
import { transformTextHTML, undefinedMacros, type ParseHTML } from './text-html.ts';

/**
 * The measurement, turned into a deck.
 *
 * Every decision the importer makes lives in this file, over plain JSON that a
 * browser produced somewhere else. That split is deliberate: the probe is a
 * dumb walker that is awkward to test, so it is kept small and dumb, and all
 * the judgement sits here where a recorded measurement is a unit-test fixture.
 */

export interface ClassifyOptions {
  title?: string;
  /** Rewrites an `<img>`'s `src` — used to upload each picture to the deck. */
  resolveImage?: (src: string) => string;
  /** Injected so the mapping rules can be tested without a browser. */
  parseHTML?: ParseHTML;
}

export interface ClassifyResult {
  deck: Deck;
  report: Report;
}

export function classify(measurement: Measurement, options: ClassifyOptions = {}): ClassifyResult {
  const report = new Report();
  const macros = measurement.macros ?? undefined;
  const formulas: string[] = [];

  for (const warning of measurement.warnings) report.add('note', warning);

  const classified = measurement.slides.map((slide) => classifySlide(slide, options, report, formulas));
  const { slides, master } = hoistMaster(classified, report);

  reportMissingMacros(formulas, macros, report);

  return {
    deck: createDeck({
      meta: {
        title: options.title || measurement.title || 'Imported deck',
        width: measurement.width,
        height: measurement.height,
        // Nothing in a static import animates; a deck that wants transitions
        // can set one afterwards, and guessing would be inventing intent.
        transition: 'none',
        ...(macros ? { mathMacros: macros } : null),
        ...(master ? { master } : null),
      },
      slides,
    }),
    report,
  };
}

/**
 * The background most slides share becomes the deck's master.
 *
 * Measuring gives every slide its own copy of the theme's artwork, which is
 * true and useless: changing the logo on a seventy-slide deck would be seventy
 * edits, so nobody would change it. Hoisting the common one makes it one edit,
 * and the slides that genuinely differ keep theirs.
 *
 * A slide that painted nothing is given an explicit `none` rather than being
 * left blank, because blank now means "whatever the master says" — and a title
 * slide that had no chrome in the original must not acquire some here.
 */
function hoistMaster(
  slides: readonly Slide[],
  report: Report,
): { slides: Slide[]; master?: Background } {
  const counts = new Map<string, number>();
  for (const slide of slides) {
    if (!slide.background) continue;
    const key = JSON.stringify(slide.background);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  let shared: string | undefined;
  let most = 1;
  for (const [key, count] of counts) {
    if (count > most) {
      shared = key;
      most = count;
    }
  }

  if (shared === undefined) return { slides: [...slides] };

  report.add(
    'note',
    `The background ${most} slides share became the deck's master — change it once and they all follow.`,
  );

  return {
    master: JSON.parse(shared) as Background,
    slides: slides.map((slide) => {
      if (JSON.stringify(slide.background) === shared) {
        const { background: _hoisted, ...rest } = slide;
        return rest;
      }
      return slide.background ? slide : { ...slide, background: { type: 'none' as const } };
    }),
  };
}

/**
 * Which of the deck's own shorthands did not come with it.
 *
 * KaTeX draws an undefined macro as red literal text instead of failing, so a
 * deck imported without its author's preamble is broken in a way that is easy
 * to miss forty slides in. Naming the macros makes it something the person
 * importing can fix, by putting them in the deck's `mathMacros`.
 */
function reportMissingMacros(
  formulas: readonly string[],
  macros: Record<string, string> | undefined,
  report: Report,
): void {
  const missing = new Set<string>();

  for (const latex of formulas) {
    for (const name of undefinedMacros(katexMathRenderer.render(latex, { display: false, macros }))) {
      missing.add(name);
    }
  }

  if (missing.size === 0) return;

  report.add(
    'approximated',
    `${missing.size} LaTeX ${missing.size === 1 ? 'command is' : 'commands are'} not defined and will draw in red: ` +
      `${[...missing].sort().join(', ')}. If they are your own shorthands, add them to the deck's maths macros.`,
  );
}

function classifySlide(
  slide: MeasuredSlide,
  options: ClassifyOptions,
  report: Report,
  formulas: string[],
): Slide {
  const elements: Element[] = [];

  // `::before` paints behind the slide's content and `::after` in front of it,
  // and an element's index *is* its z-order — so the order of these three loops
  // is the whole implementation of that rule.
  for (const pseudo of slide.pseudo) {
    if (pseudo.which === 'before') chrome(pseudo, slide, report, elements);
  }

  for (const child of slide.children) {
    collect(child, slide, options, report, elements, formulas);
  }

  for (const pseudo of slide.pseudo) {
    if (pseudo.which === 'after') chrome(pseudo, slide, report, elements);
  }

  const background = backgroundFor(slide, report);

  return createSlide({
    elements,
    notes: '',
    ...(background ? { background } : null),
  });
}

/**
 * How deep to cut.
 *
 * Measuring gives us where a box is, but openslides re-lays-out whatever is
 * *inside* that box under its own stylesheet — so a node is only safe to keep
 * whole when `deck.css` can reproduce its interior. Anything else has to be
 * broken apart until it can.
 */
function collect(
  node: MeasuredNode,
  slide: MeasuredSlide,
  options: ClassifyOptions,
  report: Report,
  out: Element[],
  formulas: string[],
): void {
  if (isInvisible(node)) return;

  if (node.tag === 'img') {
    out.push(imageElement(node, options));
    return;
  }

  // No representation, and rasterising is a later slice rather than a promise
  // made here.
  if (node.tag === 'svg' || node.tag === 'canvas') {
    report.add('lost', `A drawn ${node.tag} diagram has no equivalent and was dropped.`, slide.index);
    return;
  }

  if (node.computed.writingMode && !node.computed.writingMode.startsWith('horizontal')) {
    report.add('lost', 'Vertical text has no equivalent and was dropped.', slide.index);
    return;
  }

  if (rotationOf(node.computed.transform) === null) {
    report.add('approximated', 'A scaled or skewed box was imported without its transform.', slide.index);
  }

  // A subtree holding both pictures and prose is two things, not one.
  if (node.hasMedia || isMultiColumn(node)) {
    if (node.children.length === 0) return;
    for (const child of node.children) collect(child, slide, options, report, out, formulas);
    return;
  }

  if (node.text === '') return;

  if (!isCuttable(node)) {
    for (const child of node.children) collect(child, slide, options, report, out, formulas);
    return;
  }

  out.push(textElement(node, slide, report, options, formulas));
}

/**
 * A box is only a box if the browser gave it exactly one.
 *
 * An inline element that wraps across lines reports the *union* of its line
 * boxes, which is a rectangle covering text that is not there. This one test
 * keeps every such node inside its parent's HTML, where it belongs, without
 * needing to know anything about the deck's markup.
 */
function isCuttable(node: MeasuredNode): boolean {
  return node.clientRects === 1 && !node.computed.display.startsWith('inline');
}

function isMultiColumn(node: MeasuredNode): boolean {
  return node.computed.display.includes('grid') || node.computed.display.startsWith('table');
}

function isInvisible(node: MeasuredNode): boolean {
  return (
    node.computed.visibility === 'hidden' ||
    node.computed.display === 'none' ||
    node.effectiveOpacity === 0 ||
    (node.rect.w <= 0 && node.rect.h <= 0)
  );
}

function imageElement(node: MeasuredNode, options: ClassifyOptions): Element {
  const box = boxFor(node, 'media');
  const src = node.src ?? '';

  return createElement('image', {
    ...box,
    src: options.resolveImage ? options.resolveImage(src) : src,
    fit: fitFor(node.computed.objectFit),
    rotation: rotationOf(node.computed.transform) ?? 0,
    opacity: node.effectiveOpacity,
    style: {},
    ...(node.alt ? { alt: node.alt } : null),
  });
}

function textElement(
  node: MeasuredNode,
  slide: MeasuredSlide,
  report: Report,
  options: ClassifyOptions,
  formulas: string[],
): Element {
  const box = boxFor(node, 'text');
  const fontSize = round(parseFloat(node.computed.fontSize) || 0);
  const text = transformTextHTML(node.innerHTML, options.parseHTML);
  formulas.push(...text.formulas);

  let height = box.h;
  if (overflowsVertically(node)) {
    height = node.scrollH;
    report.add(
      'approximated',
      'Text that overflowed its box in the original was given room; it will not re-fit when edited.',
      slide.index,
    );
  }

  return createElement('text', {
    x: box.x,
    y: box.y,
    w: box.w,
    h: height,
    html: text.html,
    rotation: rotationOf(node.computed.transform) ?? 0,
    opacity: node.effectiveOpacity,
    style: styleFor(node.computed, fontSize),
  });
}

/**
 * A slide's furniture — the footer caption, the slide number.
 *
 * A theme paints these with `section::after { content: "…" }`, which has no box
 * to measure and no node to walk, but whose used values are readable. They
 * arrive locked, because they are the theme talking rather than the author, and
 * a number that moves when somebody clicks the wrong thing is worse than one
 * that cannot be selected at all.
 *
 * They are per-slide data and not a rule, which is right rather than a
 * shortcut: a deck that dropped hidden slides on the way here numbers its
 * fortieth section "57", and a counter would confidently renumber it.
 */
function chrome(
  pseudo: MeasuredPseudo,
  slide: MeasuredSlide,
  report: Report,
  out: Element[],
): void {
  const { rect, content } = pseudo;
  if (content.trim() === '') return;

  if (rect.w <= 0 || rect.h <= 0) {
    report.add(
      'lost',
      `The theme draws "${content}" on this slide in a way that has no box to measure.`,
      slide.index,
    );
    return;
  }

  const fontSize = round(parseFloat(pseudo.computed.fontSize) || 0);
  const style: Style = {};
  if (fontSize > 0) style.fontSize = fontSize;

  const lineHeight = lineHeightRatio(pseudo.computed.lineHeight, fontSize);
  if (lineHeight !== null) style.lineHeight = lineHeight;
  if (pseudo.computed.color) style.color = pseudo.computed.color;
  if (pseudo.computed.fontFamily) style.fontFamily = pseudo.computed.fontFamily;

  const weight = Number(pseudo.computed.fontWeight);
  if (!Number.isNaN(weight) && weight !== 400) style.fontWeight = weight;
  if (pseudo.computed.textAlign === 'center' || pseudo.computed.textAlign === 'right') {
    style.align = pseudo.computed.textAlign;
  }

  out.push(
    createElement('text', {
      x: rect.x,
      y: rect.y,
      w: rect.w,
      h: rect.h,
      html: `<p>${escapeHtml(content)}</p>`,
      locked: true,
      rotation: 0,
      opacity: 1,
      style,
    }),
  );
}

/**
 * A slide's own painted background. reveal's `data-background-*` layer is not
 * used — `packages/render` paints backgrounds as ordinary CSS so both renderers
 * agree — so what matters is what the section actually computed.
 *
 * A **single** image layer is a background. Several of them are a master: a
 * theme draws its logos and rules by stacking layers on the section, each with
 * its own size and position, and the schema has one image with one size. Taking
 * the first layer and stretching it to `cover` turns a small corner wordmark
 * into a full-bleed watermark, which is worse than not importing it — so
 * layered backgrounds are left for the deck's theme and reported here.
 */
function backgroundFor(slide: MeasuredSlide, report: Report): Slide['background'] {
  const { backgroundColor, backgroundImage, backgroundSize, backgroundPosition, backgroundRepeat } =
    slide.computed;
  const colour = paintedColour(backgroundColor);
  const images = backgroundImage && backgroundImage !== 'none' ? splitLayers(backgroundImage) : [];

  if (images.length === 0) return colour ? { type: 'color', color: colour } : undefined;

  // Parallel lists, and CSS repeats a short one to fill a long one — so index
  // arithmetic, not zipping, is what reproduces what the browser did.
  const sizes = splitLayers(backgroundSize);
  const positions = splitLayers(backgroundPosition);
  const repeats = splitLayers(backgroundRepeat);

  const layers = images.flatMap((image, index) => {
    const src = urlIn(image);
    if (!src) {
      // A gradient layer. Representable on its own, but not stacked with
      // images, and inventing an order for it would be worse than saying so.
      report.add('approximated', 'A gradient in the slide master was not imported.', slide.index);
      return [];
    }
    return [
      {
        src,
        size: cycle(sizes, index) || 'auto',
        position: cycle(positions, index) || '0% 0%',
        repeat: cycle(repeats, index) || 'no-repeat',
      },
    ];
  });

  if (layers.length === 0) return colour ? { type: 'color', color: colour } : undefined;

  // One image is an ordinary background, and stays one: it is the shape the
  // inspector can edit, and every deck that was authored here already uses it.
  if (layers.length === 1 && layers[0]) {
    const only = layers[0];
    return {
      type: 'image',
      src: only.src,
      size: only.size.trim() === 'contain' ? 'contain' : 'cover',
      position: only.position || 'center',
    };
  }

  return { type: 'layers', layers, ...(colour ? { color: colour } : null) };
}

/** Everything except "no paint at all" — an unset background reads as this. */
function paintedColour(value: string): string | undefined {
  if (!value || /^rgba\(0,\s*0,\s*0,\s*0\)$|^transparent$/.test(value)) return undefined;
  return value;
}

function urlIn(layer: string): string | undefined {
  return /url\(["']?([^"')]+)["']?\)/.exec(layer)?.[1];
}

/** CSS repeats a background list to the length of the image list. */
function cycle(values: readonly string[], index: number): string {
  return values.length === 0 ? '' : (values[index % values.length] ?? '');
}

/** Splits a comma-separated background list without cutting inside `url(...)`. */
export function splitLayers(value: string): string[] {
  const layers: string[] = [];
  let depth = 0;
  let current = '';

  for (const character of value) {
    if (character === '(') depth += 1;
    if (character === ')') depth -= 1;
    if (character === ',' && depth === 0) {
      layers.push(current.trim());
      current = '';
    } else {
      current += character;
    }
  }

  if (current.trim()) layers.push(current.trim());
  return layers;
}
