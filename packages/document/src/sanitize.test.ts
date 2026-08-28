import { describe, expect, it } from 'vitest';
import { sanitizeDeckHtml, sanitizeThemeCss } from './sanitize.ts';

describe('deck sanitization', () => {
  it('keeps reveal markup and removes executable content', () => {
    const html = sanitizeDeckHtml('<section data-transition="fade"><img src="x" onerror="alert(1)"><script>x</script></section>');
    expect(html).toContain('data-transition="fade"');
    expect(html).toContain('<img src="x" />');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('script');
  });

  it('forces iframe isolation', () => {
    expect(sanitizeDeckHtml('<iframe src="https://example.com" sandbox="allow-same-origin"></iframe>'))
      .toContain('sandbox="allow-scripts allow-presentation"');
  });

  it('drops imports and executable CSS', () => {
    expect(sanitizeThemeCss('@import "x"; .x{background:url(javascript:boom)}')).toBe(' .x{background:url("")}');
  });
});
