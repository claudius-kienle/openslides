import { describe, expect, it } from 'vitest';
import { scopeThemeCss } from './theme-css.ts';

/**
 * The safety property, stated as tests: whatever a deck's stylesheet says, the
 * result applies inside `.os-stage` and nowhere else.
 *
 * A deck is a document and a document can come from anywhere, so this is the
 * boundary between "the author styled their slides" and "the author styled the
 * application".
 */

describe('scoping a theme', () => {
  it('rewrites the selectors a reveal or slides.com theme uses for the slide', () => {
    expect(scopeThemeCss(':root { --accent: red }')).toBe('.os-stage{ --accent: red }');
    expect(scopeThemeCss('body { color: red }')).toBe('.os-stage{ color: red }');
    expect(scopeThemeCss('.reveal .slides section { color: red }')).toBe('.os-stage{ color: red }');
  });

  it('keeps what qualifies a root selector, so a theme layer still lands', () => {
    expect(scopeThemeCss(':root::before { content: "" }')).toBe('.os-stage::before{ content: "" }');
  });

  it('puts everything else inside the slide', () => {
    expect(scopeThemeCss('h2 { color: red }')).toBe('.os-stage h2{ color: red }');
    expect(scopeThemeCss('.reveal .slides section > h2 { color: red }')).toBe(
      '.os-stage h2{ color: red }',
    );
  });

  it('scopes every selector in a list, not just the first', () => {
    expect(scopeThemeCss('h1, h2 { color: red }')).toBe('.os-stage h1, .os-stage h2{ color: red }');
  });

  it('refuses to reach outside the slide', () => {
    // A selector naming the application's own furniture ends up looking for it
    // inside a slide, where there is none.
    expect(scopeThemeCss('.os-toolbar { display: none }')).toBe('.os-stage .os-toolbar{ display: none }');
    expect(scopeThemeCss('html:has(.os-panel) { display: none }')).toBe(
      '.os-stage:has(.os-panel){ display: none }',
    );

    // Dropped rather than prefixed: `.os-stage body` matches nothing either, but
    // keeping it would suggest the rule had been honoured somewhere.
    expect(scopeThemeCss('body .os-toolbar { display: none }')).toBe('');
    expect(scopeThemeCss('h1 :root { color: red }')).toBe('');
  });

  it('drops @import, which is how a document reaches the network', () => {
    expect(scopeThemeCss('@import url("https://example.test/x.css"); h1 { color: red }')).toBe(
      '.os-stage h1{ color: red }',
    );
  });

  it('keeps @font-face as it stands — it has no selector to scope', () => {
    const css = '@font-face { font-family: Inter; src: url(data:font/woff2;base64,AAA) }';
    expect(scopeThemeCss(css)).toContain('@font-face');
    expect(scopeThemeCss(css)).toContain('Inter');
  });

  it('scopes inside @media as well as outside it', () => {
    expect(scopeThemeCss('@media print { h1 { color: red } }')).toBe(
      '@media print{.os-stage h1{ color: red }}',
    );
  });

  it('is not fooled by a brace inside a comment or a string', () => {
    expect(scopeThemeCss('/* } */ h1 { color: red }')).toBe('.os-stage h1{ color: red }');
    expect(scopeThemeCss('h1 { content: "}" }')).toBe('.os-stage h1{ content: "}" }');
  });

  it('drops an at-rule it does not understand rather than passing it through', () => {
    expect(scopeThemeCss('@unknown thing { h1 { color: red } }')).toBe('');
  });

  it('is idempotent, so a stored theme can be rescoped on every render', () => {
    const once = scopeThemeCss('.reveal .slides section > h2, :root { color: red }');
    expect(scopeThemeCss(once)).toBe(once);
  });

  it('has nothing to say about an empty theme', () => {
    expect(scopeThemeCss('')).toBe('');
    expect(scopeThemeCss('   ')).toBe('');
  });
});
