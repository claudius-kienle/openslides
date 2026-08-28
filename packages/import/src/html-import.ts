import { newId, sanitizeDeckHtml, sanitizeThemeCss } from '@openslides/document';
import type { Bundle } from './bundle.ts';
import { inlineBundle } from './inline.ts';
import { Report, type ImportFinding } from './report.ts';

export interface HtmlImportResult {
  title: string;
  slidesHtml: string;
  themeCss: string;
  slides: number;
  objects: number;
  /** What the bundle referenced but could not supply. */
  findings: ImportFinding[];
}

/** Preserve authored Reveal markup instead of measuring and classifying it. */
export function importHtmlDeck(bundle: Bundle, entry: string): HtmlImportResult {
  const { html, themeCss, missing } = inlineBundle(bundle, entry);
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const source = parsed.querySelector('.reveal .slides') ?? parsed.querySelector('.slides');
  if (!source) throw new Error('No .reveal .slides presentation was found.');
  const safe = new DOMParser().parseFromString(`<div>${sanitizeDeckHtml(source.innerHTML)}</div>`, 'text/html');
  const container = safe.body.firstElementChild!;
  const slides = [...container.children].filter((node) => node.tagName === 'SECTION');
  let objects = 0;
  for (const slide of slides) {
    if (!slide.hasAttribute('data-os-slide-id')) slide.setAttribute('data-os-slide-id', newId('slide'));
    for (const child of [...slide.children]) {
      if (child.tagName === 'SECTION' || (child.tagName === 'ASIDE' && child.classList.contains('notes'))) continue;
      if (!child.hasAttribute('data-os-id')) child.setAttribute('data-os-id', newId('object'));
      objects += 1;
    }
  }
  return {
    findings: describeMissing(missing, themeCss),
    title: parsed.title || 'Imported deck',
    slidesHtml: slides.map((slide) => slide.outerHTML).join(''),
    themeCss: sanitizeThemeCss(themeCss),
    slides: slides.length,
    objects,
  };
}

/**
 * A deck keeps its geometry in its stylesheet, so a stylesheet that was linked
 * but not found is not a detail — it is the whole look of the deck, gone. That
 * happens for an ordinary reason: a copy of a deck moved one folder deeper
 * still says `../../css/theme.css`, which now points outside the bundle. Saying
 * so here is the difference between "the import is broken" and "that copy of
 * the deck is."
 */
function describeMissing(missing: readonly string[], themeCss: string): ImportFinding[] {
  const report = new Report();

  if (themeCss.trim() === '') {
    report.add('lost', 'No stylesheet came across, so the deck is showing unstyled. Check that the entry file you picked is the one whose relative paths reach the CSS.');
  }
  for (const path of missing) {
    report.add(/\.css$/i.test(path) ? 'lost' : 'approximated', `${path} is linked by the deck but is not in the bundle.`);
  }

  return report.summarise();
}
