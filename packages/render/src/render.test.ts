import { createDeck, createElement, createFixtureDeck, createSlide } from '@openslides/schema';
import { describe, expect, it } from 'vitest';
import { renderDeckHTML, renderSlideHTML } from './html.ts';
import { planElement, planSlide } from './plan.ts';
import { cssText, elementFrameStyle, slideBackgroundStyle } from './style.ts';

/**
 * The invariants the editor↔reveal parity rests on. The pixel comparison in
 * `tests/parity.spec.ts` is the real proof; these tests localise the failure
 * when it breaks, and run without a browser.
 */

const shape = (init: Parameters<typeof createElement<'shape'>>[1]) => createElement('shape', init);

describe('cssText', () => {
  it('appends px to lengths and leaves unitless properties alone', () => {
    expect(cssText({ left: 10, opacity: 0.5, fontWeight: 700, lineHeight: 1.2 })).toBe(
      'left:10px;opacity:0.5;font-weight:700;line-height:1.2',
    );
  });

  it('drops undefined values rather than emitting empty declarations', () => {
    expect(cssText({ left: 10, transform: undefined })).toBe('left:10px');
  });
});

describe('elementFrameStyle', () => {
  it('places the element in logical pixels', () => {
    expect(elementFrameStyle(shape({ x: 1, y: 2, w: 3, h: 4 }))).toMatchObject({
      left: 1,
      top: 2,
      width: 3,
      height: 4,
    });
  });

  it('emits a rotation only when there is one', () => {
    expect(elementFrameStyle(shape({ rotation: 0 })).transform).toBeUndefined();
    expect(elementFrameStyle(shape({ rotation: -12 })).transform).toBe('rotate(-12deg)');
  });
});

describe('render modes', () => {
  const deck = createDeck({
    slides: [
      createSlide({
        id: 's1',
        autoAnimate: true,
        elements: [
          shape({
            id: 'a',
            fragment: { index: 2, effect: 'fade-up' },
            autoAnimateId: 'logo',
          }),
        ],
      }),
    ],
  });
  const slide = deck.slides[0]!;

  it('hides fragments from the editor, so nothing is invisible while you edit', () => {
    const editing = planElement(slide.elements[0]!, { mode: 'edit' });
    expect(editing.frame.className).not.toContain('fragment');
    expect(editing.frame.attrs['data-fragment-index']).toBeUndefined();
  });

  it('emits reveal fragment attributes when presenting', () => {
    const presenting = planElement(slide.elements[0]!, { mode: 'present' });
    expect(presenting.frame.className).toContain('fragment fade-up');
    expect(presenting.frame.attrs['data-fragment-index']).toBe('2');
  });

  it('keeps our element id separate from reveal auto-animate matching', () => {
    const presenting = planElement(slide.elements[0]!, { mode: 'present' });
    expect(presenting.frame.attrs['data-el-id']).toBe('a');
    expect(presenting.frame.attrs['data-id']).toBe('logo');
  });

  it('gives the stage the deck-wide logical size in both modes', () => {
    for (const mode of ['edit', 'present'] as const) {
      expect(planSlide(slide, deck, { mode }).stage.style).toMatchObject({ width: 1280, height: 720 });
    }
  });
});

describe('serialisation', () => {
  it('writes exactly the plan the editor renders from', () => {
    const deck = createFixtureDeck();
    const plan = planSlide(deck.slides[0]!, deck, { mode: 'present' });
    const html = renderSlideHTML(plan);

    for (const element of plan.elements) {
      expect(html).toContain(cssText(element.frame.style));
      expect(html).toContain(`data-el-id="${element.id}"`);
    }
  });

  it('highlights code identically in both renderers, from one call', () => {
    const deck = createDeck({
      slides: [
        createSlide({
          elements: [createElement('code', { id: 'c', code: 'const x = 1;', language: 'ts' })],
        }),
      ],
    });
    const html = renderDeckHTML(deck, { mode: 'present' });

    expect(html).toContain('hljs-keyword');
    // The editor plans the same element through the same registry entry.
    expect(planSlide(deck.slides[0]!, deck, { mode: 'edit' }).elements[0]?.inner.html).toBe(
      planSlide(deck.slides[0]!, deck, { mode: 'present' }).elements[0]?.inner.html,
    );
  });

  it('falls back to escaped plain text for an unknown language', () => {
    const deck = createDeck({
      slides: [
        createSlide({
          elements: [createElement('code', { id: 'c', code: 'a < b', language: 'brainfuck' })],
        }),
      ],
    });
    const html = renderDeckHTML(deck, { mode: 'present' });
    expect(html).toContain('a &lt; b');
    expect(html).not.toContain('hljs-');
  });

  it('escapes code content instead of letting it become markup', () => {
    const deck = createDeck({
      slides: [
        createSlide({
          elements: [createElement('code', { id: 'c', code: '<script>alert(1)</script>' })],
        }),
      ],
    });
    const html = renderDeckHTML(deck, { mode: 'present' });

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('paints slide backgrounds as ordinary CSS, not reveal background layers', () => {
    const deck = createFixtureDeck();
    const html = renderDeckHTML(deck, { mode: 'present' });

    expect(html).not.toContain('data-background');
    expect(html).toContain('background:linear-gradient(135deg,#1e1b4b,#0f172a 60%)');
  });
});

describe('a layered slide background', () => {
  const LAYERS = {
    type: 'layers' as const,
    color: '#fff',
    layers: [
      { src: 'logo.png', size: '180px auto', position: 'right 30px bottom 20px', repeat: 'no-repeat' },
      { src: 'rule.png', size: '100% 12px', position: 'left top', repeat: 'repeat-x' },
    ],
  };

  it('paints every layer, in CSS order, as four parallel lists', () => {
    expect(slideBackgroundStyle(LAYERS)).toEqual({
      backgroundColor: '#fff',
      backgroundImage: 'url("logo.png"), url("rule.png")',
      backgroundSize: '180px auto, 100% 12px',
      backgroundPosition: 'right 30px bottom 20px, left top',
      backgroundRepeat: 'no-repeat, repeat-x',
    });
  });

  it('defaults every part rather than omitting it', () => {
    // A short list is repeated by CSS to fill a long one, so an omitted
    // `no-repeat` would tile a corner logo across the whole slide.
    const style = slideBackgroundStyle({ type: 'layers', layers: [{ src: 'a.png' }, { src: 'b.png' }] });

    expect(style.backgroundRepeat).toBe('no-repeat, no-repeat');
    expect(style.backgroundSize).toBe('auto, auto');
    expect(style.backgroundPosition).toBe('0% 0%, 0% 0%');
  });

  it('falls back to the colour when a master has no layers left', () => {
    expect(slideBackgroundStyle({ type: 'layers', color: '#123', layers: [] })).toEqual({
      background: '#123',
    });
  });
});
