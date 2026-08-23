import { describe, expect, it } from 'vitest';
import { classify } from './classify.ts';
import type { MeasuredPseudo, MeasuredSlide, Measurement } from './measurement.ts';

/**
 * The mapping rules, over the JSON a browser handed back.
 *
 * No browser is needed here, which is the point of the split: the probe is a
 * dumb walker that is awkward to test, so every decision lives in `classify.ts`
 * where a measurement is just a value.
 */

const NO_PAINT: MeasuredSlide['computed'] = {
  backgroundColor: 'rgba(0, 0, 0, 0)',
  backgroundImage: 'none',
  backgroundPosition: '0% 0%',
  backgroundSize: 'auto',
  backgroundRepeat: 'repeat',
};

function slide(overrides: Partial<MeasuredSlide> = {}): MeasuredSlide {
  return {
    index: 0,
    className: '',
    dataset: {},
    computed: NO_PAINT,
    pseudo: [],
    children: [],
    ...overrides,
  };
}

function measurement(...slides: MeasuredSlide[]): Measurement {
  return { title: 'Deck', width: 1280, height: 720, macros: null, slides, warnings: [] };
}

const PSEUDO_STYLE: MeasuredPseudo['computed'] = {
  color: 'rgb(80, 80, 80)',
  fontFamily: 'Inter',
  fontSize: '14px',
  fontWeight: '400',
  textAlign: 'right',
  lineHeight: 'normal',
};

describe('the slide master', () => {
  const MASTER = {
    backgroundColor: 'rgb(255, 255, 255)',
    backgroundImage: 'url("data:image/png;base64,AAA"), url("data:image/png;base64,BBB")',
    backgroundPosition: 'right 30px bottom 20px, left top',
    backgroundSize: '180px auto, 100% 12px',
    backgroundRepeat: 'no-repeat',
  };

  it('keeps a stack of layers as a stack', () => {
    const { deck } = classify(measurement(slide({ computed: MASTER })));

    expect(deck.slides[0]?.background).toEqual({
      type: 'layers',
      color: 'rgb(255, 255, 255)',
      layers: [
        {
          src: 'data:image/png;base64,AAA',
          size: '180px auto',
          position: 'right 30px bottom 20px',
          repeat: 'no-repeat',
        },
        {
          src: 'data:image/png;base64,BBB',
          size: '100% 12px',
          position: 'left top',
          // CSS repeats a short list to fill a long one, and so does this.
          repeat: 'no-repeat',
        },
      ],
    });
  });

  it('does not report a master it has imported', () => {
    const { report } = classify(measurement(slide({ computed: MASTER })));
    expect(report.summarise()).toEqual([]);
  });

  it('leaves a single image as an ordinary background the inspector can edit', () => {
    const { deck } = classify(
      measurement(
        slide({
          computed: { ...NO_PAINT, backgroundImage: 'url("photo.jpg")', backgroundSize: 'cover' },
        }),
      ),
    );

    expect(deck.slides[0]?.background).toMatchObject({ type: 'image', src: 'photo.jpg' });
  });

  it('says so when a layer is a gradient it cannot stack', () => {
    const { deck, report } = classify(
      measurement(
        slide({
          computed: {
            ...NO_PAINT,
            backgroundImage: 'url("a.png"), linear-gradient(red, blue)',
            backgroundSize: 'auto, auto',
            backgroundPosition: '0% 0%, 0% 0%',
          },
        }),
      ),
    );

    expect(report.summarise()[0]?.message).toMatch(/gradient/);
    expect(deck.slides[0]?.background).toMatchObject({ type: 'image', src: 'a.png' });
  });
});

describe("the theme's own text", () => {
  const NUMBER: MeasuredPseudo = {
    which: 'after',
    content: '57',
    rect: { x: 1160, y: 660, w: 60, h: 20 },
    computed: PSEUDO_STYLE,
  };

  it('places a slide number as a locked element, at the number the source used', () => {
    const { deck } = classify(measurement(slide({ pseudo: [NUMBER] })));
    const element = deck.slides[0]?.elements[0];

    expect(element).toMatchObject({ type: 'text', x: 1160, y: 660, w: 60, h: 20, locked: true });
    expect(element?.type === 'text' && element.html).toBe('<p>57</p>');
  });

  it('paints ::before behind the slide and ::after in front of it', () => {
    const { deck } = classify(
      measurement(
        slide({
          pseudo: [
            { ...NUMBER, which: 'before', content: 'behind' },
            { ...NUMBER, which: 'after', content: 'in front' },
          ],
        }),
      ),
    );

    // Array order is z-order, so this ordering is the rule itself.
    expect(deck.slides[0]?.elements.map((el) => (el.type === 'text' ? el.html : ''))).toEqual([
      '<p>behind</p>',
      '<p>in front</p>',
    ]);
  });

  it('escapes what the theme wrote rather than trusting it', () => {
    const { deck } = classify(
      measurement(slide({ pseudo: [{ ...NUMBER, content: '<img src=x onerror=alert(1)>' }] })),
    );
    const element = deck.slides[0]?.elements[0];

    expect(element?.type === 'text' && element.html).toBe(
      '<p>&lt;img src=x onerror=alert(1)&gt;</p>',
    );
  });

  it('reports a pseudo-element with no box instead of putting a 0×0 box on the slide', () => {
    const { deck, report } = classify(
      measurement(slide({ pseudo: [{ ...NUMBER, rect: { x: 0, y: 0, w: 0, h: 0 } }] })),
    );

    expect(deck.slides[0]?.elements).toEqual([]);
    expect(report.summarise()[0]?.severity).toBe('lost');
  });
});

describe('the deck master', () => {
  const MASTER: MeasuredSlide['computed'] = {
    ...NO_PAINT,
    backgroundColor: 'rgb(255, 255, 255)',
    backgroundImage: 'url("logo.png"), url("rule.png")',
  };

  it('hoists the background most slides share, so changing it is one edit', () => {
    const { deck } = classify(
      measurement(
        slide({ index: 0, computed: MASTER }),
        slide({ index: 1, computed: MASTER }),
        slide({ index: 2, computed: MASTER }),
      ),
    );

    expect(deck.meta.master).toMatchObject({ type: 'layers' });
    expect(deck.slides.every((it) => it.background === undefined)).toBe(true);
  });

  it('leaves a slide that genuinely differs with its own background', () => {
    const { deck } = classify(
      measurement(
        slide({ index: 0, computed: MASTER }),
        slide({ index: 1, computed: MASTER }),
        slide({ index: 2, computed: { ...NO_PAINT, backgroundColor: 'rgb(0, 0, 0)' } }),
      ),
    );

    expect(deck.slides[2]?.background).toEqual({ type: 'color', color: 'rgb(0, 0, 0)' });
  });

  it('gives a slide that painted nothing an explicit none, so it stays bare', () => {
    // Blank now means "whatever the master says", and a title slide that had no
    // chrome in the original must not acquire the deck's.
    const { deck } = classify(
      measurement(slide({ index: 0, computed: MASTER }), slide({ index: 1, computed: MASTER }), slide({ index: 2 })),
    );

    expect(deck.slides[2]?.background).toEqual({ type: 'none' });
  });

  it('hoists nothing when no two slides agree', () => {
    const { deck } = classify(
      measurement(
        slide({ index: 0, computed: { ...NO_PAINT, backgroundColor: 'rgb(1, 1, 1)' } }),
        slide({ index: 1, computed: { ...NO_PAINT, backgroundColor: 'rgb(2, 2, 2)' } }),
      ),
    );

    expect(deck.meta.master).toBeUndefined();
    expect(deck.slides[0]?.background).toEqual({ type: 'color', color: 'rgb(1, 1, 1)' });
  });
});
