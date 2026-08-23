import { describe, expect, it } from 'vitest';
import { DECK_CSS } from './deck-css.ts';
import { KATEX_CSS } from './katex-css.ts';

/**
 * Both stylesheets are template literals holding CSS, and both are inlined into
 * a `<style>` element by `renderStandaloneHTML`. That makes two mistakes
 * possible that no type check reports usefully.
 */
describe.each([
  ['DECK_CSS', DECK_CSS],
  ['KATEX_CSS', KATEX_CSS],
])('%s', (_name, css) => {
  /**
   * A backtick ends the template early, and the syntax errors then point at
   * whatever follows rather than at the character responsible. Quote
   * identifiers in these files' comments with "double quotes".
   */
  it('contains no backtick', () => {
    expect(css).not.toContain('`');
  });

  /** `</style>` inside it would close the element it is inlined into. */
  it('cannot close the style element it is inlined into', () => {
    expect(css.toLowerCase()).not.toContain('</style');
  });

  it('has balanced braces', () => {
    const open = (css.match(/{/g) ?? []).length;
    const close = (css.match(/}/g) ?? []).length;
    expect(open).toBe(close);
  });
});

/**
 * Containment is what lets a deck — including an imported one, whose CSS we did
 * not write — be styled without reaching the application around it.
 */
describe('scoping', () => {
  it('scopes every KaTeX rule to the stage', () => {
    const selectors = [...KATEX_CSS.matchAll(/(?:^|})([^{}@]+){/g)]
      .map((match) => match[1]?.trim())
      .filter((selector): selector is string => Boolean(selector));

    expect(selectors.length).toBeGreaterThan(100);
    expect(selectors.filter((selector) => !selector.startsWith('.os-stage'))).toEqual([]);
  });

  /** Embedded rather than referenced, so a standalone export needs no server. */
  it('embeds KaTeX faces instead of pointing at files', () => {
    expect(KATEX_CSS).toContain('data:font/woff2;base64,');
    expect(KATEX_CSS).not.toMatch(/url\(["']?fonts\//);
  });
});
