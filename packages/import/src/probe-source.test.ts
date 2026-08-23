import { describe, expect, it } from 'vitest';
import { PROBE_SOURCE } from './probe-source.ts';

/**
 * The probe is a string of JavaScript inside a template literal, which makes
 * two mistakes possible that no type check would catch.
 */
describe('the probe source', () => {
  it('carries the placeholders the measurer substitutes', () => {
    expect(PROBE_SOURCE).toContain('__WIDTH__');
    expect(PROBE_SOURCE).toContain('__HEIGHT__');
  });

  /**
   * A backtick would end the template early. The resulting syntax errors point
   * at whatever follows, never at the offending character, so this exists to
   * name the actual problem.
   */
  it('contains no backtick', () => {
    expect(PROBE_SOURCE).not.toContain('`');
  });

  /** `</script>` inside it would close the tag it is injected into. */
  it('cannot close the script tag it is injected into', () => {
    expect(PROBE_SOURCE.toLowerCase()).not.toContain('</script');
  });

  it('is valid JavaScript', () => {
    const source = PROBE_SOURCE.replace('__WIDTH__', '1280').replace('__HEIGHT__', '720');
    expect(() => new Function(source)).not.toThrow();
  });

  /**
   * The frame is on an opaque origin and cannot be read from outside, so the
   * only way a measurement gets out is by posting it.
   */
  it('reports over postMessage', () => {
    expect(PROBE_SOURCE).toContain('openslides-measured');
    expect(PROBE_SOURCE).toContain('openslides-measure-failed');
    expect(PROBE_SOURCE).toContain('parent.postMessage');
  });

  /**
   * A hidden frame never paints, and Chromium does not run rAF for content it
   * is not painting — so a rAF here waits forever. This has already cost one
   * debugging session.
   */
  it('does not wait on requestAnimationFrame', () => {
    // The word appears in the comment explaining why; the call must not.
    expect(PROBE_SOURCE).not.toMatch(/requestAnimationFrame\s*\(/);
  });

  /**
   * Visibility inherits. Forcing it on the sections — the obvious way to lay
   * them out without painting them — makes every node in the deck report itself
   * hidden, and the importer then faithfully discards the entire deck.
   */
  it('does not force visibility on the slides', () => {
    expect(PROBE_SOURCE).not.toContain("'visibility', 'hidden'");
  });
});
