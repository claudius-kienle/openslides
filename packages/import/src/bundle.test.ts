import { describe, expect, it } from 'vitest';
import { findEntryCandidates, isExternalUrl, normalisePath, resolvePath, type Bundle } from './bundle.ts';

const encoder = new TextEncoder();

function bundleOf(files: Record<string, string>): Bundle {
  return {
    files: new Map(Object.entries(files).map(([path, text]) => [path, encoder.encode(text)])),
    label: 'test',
  };
}

describe('normalisePath', () => {
  it('collapses . and .. and strips leading slashes', () => {
    expect(normalisePath('./a/b')).toBe('a/b');
    expect(normalisePath('/a/b')).toBe('a/b');
    expect(normalisePath('a/./b')).toBe('a/b');
    expect(normalisePath('a/b/../c')).toBe('a/c');
    expect(normalisePath('a//b')).toBe('a/b');
  });

  it('leaves the characters people put in filenames alone', () => {
    expect(normalisePath('img/a b [1].png')).toBe('img/a b [1].png');
  });
});

describe('resolvePath', () => {
  /**
   * The case that decides whether a theme's logos survive: a rule inside
   * `css/theme.css` asking for `../assets/logo.png` means `assets/logo.png`,
   * not something relative to the deck that linked the stylesheet.
   */
  it('resolves against the referring file, not the document', () => {
    expect(resolvePath('css/theme.css', '../assets/logo.png')).toBe('assets/logo.png');
    expect(resolvePath('decks/one/index.html', '../../css/theme.css')).toBe('css/theme.css');
    expect(resolvePath('decks/one/index.html', 'img/a.png')).toBe('decks/one/img/a.png');
    expect(resolvePath('index.html', 'img/a.png')).toBe('img/a.png');
  });
});

describe('isExternalUrl', () => {
  it('leaves anything we cannot find in the bundle alone', () => {
    expect(isExternalUrl('https://cdn.example/reveal.js')).toBe(true);
    expect(isExternalUrl('//cdn.example/reveal.js')).toBe(true);
    expect(isExternalUrl('data:image/png;base64,AAAA')).toBe(true);
    expect(isExternalUrl('#anchor')).toBe(true);
    expect(isExternalUrl('')).toBe(true);
    expect(isExternalUrl('img/a.png')).toBe(false);
    expect(isExternalUrl('../css/theme.css')).toBe(false);
  });
});

describe('findEntryCandidates', () => {
  const deck = '<div class="reveal"><div class="slides"><section>a</section><section>b</section></div></div>';

  it('ranks real decks above shells and fragments', () => {
    const candidates = findEntryCandidates(
      bundleOf({
        'shell.html': '<div class="reveal"><div class="slides"><!-- SLIDES --></div></div>',
        'fragment.html': '<section>one</section>',
        'decks/big/index.html': deck + '<section>c</section>',
        'decks/small/index.html': deck,
      }),
    );

    expect(candidates.map((c) => c.path)).toEqual([
      'decks/big/index.html',
      'decks/small/index.html',
      'shell.html',
      'fragment.html',
    ]);
  });

  it('ignores files that are neither reveal nor sections', () => {
    expect(findEntryCandidates(bundleOf({ 'readme.html': '<p>nothing here</p>' }))).toEqual([]);
  });
});
