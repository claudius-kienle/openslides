import { describe, expect, it } from 'vitest';
import type { Bundle } from './bundle.ts';
import { inlineBundle } from './inline.ts';

const encoder = new TextEncoder();

function bundleOf(files: Record<string, string | Uint8Array>): Bundle {
  return {
    files: new Map(
      Object.entries(files).map(([path, contents]) => [
        path,
        typeof contents === 'string' ? encoder.encode(contents) : contents,
      ]),
    ),
    label: 'test',
  };
}

describe('inlineBundle stylesheets', () => {
  it('returns separate linked CSS as deck CSS in document order', () => {
    const result = inlineBundle(
      bundleOf({
        'index.html': '<link rel="stylesheet" href="css/theme.css"><style>.inline{color:blue}</style>',
        'css/theme.css': '.linked{color:red}',
      }),
      'index.html',
    );

    expect(result.themeCss).toBe('.linked{color:red}\n.inline{color:blue}');
    expect(result.html).not.toContain('<link');
  });

  it('resolves imports, assets, and cache-busting stylesheet URLs', () => {
    const result = inlineBundle(
      bundleOf({
        'deck/index.html': '<link href="../css/theme.css?v=3#release" rel="stylesheet">',
        'css/theme.css': '@import "parts/type.css"; .logo{background:url(../img/logo.png)}',
        'css/parts/type.css': '.title{font-weight:700}',
        'img/logo.png': new Uint8Array([137, 80, 78, 71]),
      }),
      'deck/index.html',
    );

    expect(result.themeCss).toContain('.title{font-weight:700}');
    expect(result.themeCss).toContain('.logo{background:url("data:image/png;base64,');
    expect(result.missing).toEqual([]);
  });
});

describe('inlineBundle omissions', () => {
  /**
   * A copy of a deck one folder deeper than the original still says
   * `../../css/theme.css`, which now points outside the bundle. The deck then
   * imports with no styling at all, so the path has to come back as missing
   * rather than being dropped in silence.
   */
  it('reports a stylesheet whose relative path leaves the bundle', () => {
    const entry = 'decks/00-intro/00-introduction/index.html';
    const result = inlineBundle(
      bundleOf({
        [entry]: '<link rel="stylesheet" href="../../css/theme.css">',
        'css/theme.css': '.reveal{color:red}',
      }),
      entry,
    );

    expect(result.themeCss).toBe('');
    expect(result.missing).toEqual(['decks/css/theme.css']);
  });
});
