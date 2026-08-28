import { decodeText, isExternalUrl, resolvePath, type Bundle } from './bundle.ts';

/**
 * The bundle, flattened into one self-contained HTML string.
 *
 * Every reference — stylesheets, scripts, images, fonts, `url()` inside CSS —
 * is replaced by a `data:` URI carrying the bytes. That is not an optimisation;
 * it is what makes the rest of the design possible:
 *
 * - The measuring frame runs on an **opaque origin** (`sandbox="allow-scripts"`
 *   without `allow-same-origin`), because it executes a stranger's JavaScript
 *   and `apps/collab/src/assets.ts` already refuses a lesser version of that
 *   for the same reason. An opaque origin cannot read the parent's `blob:`
 *   URLs, so `blob:` is not available and `data:` is.
 * - A deck that pulls reveal, KaTeX and its fonts from a CDN would otherwise
 *   need the network at import time. Inlined, it needs nothing.
 * - Fonts become synchronous enough that `document.fonts.ready` means what it
 *   says. A deck that measures itself — this one shrinks overset text to fit —
 *   otherwise bakes its measurements in the *fallback* face.
 */

/** Enough for a large deck, small enough that a runaway bundle fails loudly. */
export const MAX_INLINED_BYTES = 64 * 1024 * 1024;

export class BundleTooLargeError extends Error {
  constructor(readonly bytes: number) {
    super(
      `This deck inlines to ${Math.round(bytes / 1024 / 1024)} MB, over the ${
        MAX_INLINED_BYTES / 1024 / 1024
      } MB limit. Remove anything the deck does not use and try again.`,
    );
    this.name = 'BundleTooLargeError';
  }
}

export interface InlineResult {
  html: string;
  /** CSS authored by the deck, in document order and with bundle assets embedded. */
  themeCss: string;
  /** Bundle paths that were referenced but not found, for the report. */
  missing: string[];
}

const MIME: Record<string, string> = {
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  eot: 'application/vnd.ms-fontobject',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  json: 'application/json',
};

function mimeFor(path: string): string {
  const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  return MIME[extension] ?? 'application/octet-stream';
}

function toBase64(bytes: Uint8Array): string {
  // Chunked: `String.fromCharCode(...bytes)` blows the argument limit on
  // anything above a megabyte, and these are megabytes.
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

function dataUri(bytes: Uint8Array, path: string): string {
  return `data:${mimeFor(path)};base64,${toBase64(bytes)}`;
}

/**
 * Tracks how much has been inlined, and — importantly — memoises by path, so a
 * logo referenced from every slide is encoded once rather than 109 times.
 */
class Inliner {
  private readonly cache = new Map<string, string>();
  private bytes = 0;
  readonly missing = new Set<string>();

  constructor(private readonly bundle: Bundle) {}

  /** A `data:` URI for a bundle path, or `null` if there is nothing there. */
  uri(path: string): string | null {
    const cached = this.cache.get(path);
    if (cached !== undefined) return cached;

    const bytes = this.bundle.files.get(path);
    if (!bytes) {
      this.missing.add(path);
      return null;
    }

    this.bytes += bytes.length;
    if (this.bytes > MAX_INLINED_BYTES) throw new BundleTooLargeError(this.bytes);

    const uri = dataUri(bytes, path);
    this.cache.set(path, uri);
    return uri;
  }

  text(path: string): string | null {
    const bytes = this.bundle.files.get(path);
    if (!bytes) {
      this.missing.add(path);
      return null;
    }
    return decodeText(bytes);
  }
}

/**
 * Rewrites `url()` and `@import` inside a stylesheet.
 *
 * Resolution is against the stylesheet's own path, not the document's — a rule
 * in `css/theme.css` asking for `../assets/logo.png` means `assets/logo.png`.
 * Getting this wrong loses exactly the files a theme is made of.
 */
function inlineCss(css: string, base: string, inliner: Inliner, depth = 0): string {
  const withImports =
    depth > 4
      ? css
      : css.replace(
          /@import\s+(?:url\(\s*)?["']?([^"')\s]+)["']?\s*\)?\s*([^;]*);/gi,
          (whole, reference: string) => {
            if (isExternalUrl(reference)) return whole;
            const path = resolvePath(base, localReference(reference));
            const nested = inliner.text(path);
            return nested === null ? '' : inlineCss(nested, path, inliner, depth + 1);
          },
        );

  return withImports.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (whole, _quote, reference: string) => {
    if (isExternalUrl(reference)) return whole;
    const uri = inliner.uri(resolvePath(base, localReference(reference)));
    return uri === null ? whole : `url("${uri}")`;
  });
}

/**
 * Shims installed ahead of the deck's own scripts.
 *
 * On an opaque origin `history.replaceState` throws `SecurityError`, and
 * reveal.js calls it whenever a deck is configured with `hash: true` — which
 * kills initialisation before a single slide is laid out. Storage is stubbed
 * for the same class of reason. `__osRevealReady` captures the promise
 * `Reveal.initialize` returns, which is the only honest "the deck is up"
 * signal a deck offers.
 */
const SHIMS = String.raw`<script>
(function () {
  var noop = function () {};
  try { history.replaceState = noop; history.pushState = noop; } catch (e) {}

  var memory = function () {
    var store = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function (k, v) { store[k] = String(v); },
      removeItem: function (k) { delete store[k]; },
      clear: function () { store = {}; },
      key: function (i) { return Object.keys(store)[i] || null; },
      get length() { return Object.keys(store).length; }
    };
  };
  try { void localStorage.length; } catch (e) {
    try { Object.defineProperty(window, 'localStorage', { value: memory() }); } catch (e2) {}
    try { Object.defineProperty(window, 'sessionStorage', { value: memory() }); } catch (e2) {}
  }

  // Reveal is defined by a later script; wait for it, then wrap initialize.
  var wrap = function (reveal) {
    var original = reveal.initialize;
    reveal.initialize = function () {
      var result = original.apply(this, arguments);
      window.__osRevealReady = result;
      return result;
    };
  };
  var defined;
  Object.defineProperty(window, 'Reveal', {
    configurable: true,
    get: function () { return defined; },
    set: function (value) { defined = value; if (value && value.initialize) wrap(value); }
  });
})();
</script>`;

/**
 * Flattens a bundle into one HTML document with everything embedded.
 *
 * Only files reachable from the entry are touched, which is what keeps a
 * repository's unrelated contents — build output, `.git` — out of the result
 * without needing to know anything about them.
 */
export function inlineBundle(bundle: Bundle, entry: string): InlineResult {
  const source = bundle.files.get(entry);
  if (!source) throw new Error(`No such file in the bundle: ${entry}`);

  const inliner = new Inliner(bundle);
  const stylesheets: string[] = [];
  let html = decodeText(source);

  // Process both forms in one pass so their cascade order is retained and a
  // generated <style> is not mistaken for a second authored style block.
  html = html.replace(
    /<link\b([^>]*)>|<style\b([^>]*)>([\s\S]*?)<\/style>/gi,
    (whole, linkAttributes: string | undefined, styleAttributes: string | undefined, css: string | undefined) => {
      if (linkAttributes !== undefined) {
        if (!/rel\s*=\s*["']?stylesheet/i.test(linkAttributes)) return whole;
        const href = attribute(linkAttributes, 'href');
        if (href === null || isExternalUrl(href)) return whole;

        const path = resolvePath(entry, localReference(href));
        const linked = inliner.text(path);
        if (linked === null) return '';
        const inlined = inlineCss(linked, path, inliner);
        stylesheets.push(inlined);
        return `<style>${inlined}</style>`;
      }

      const inlined = inlineCss(css ?? '', entry, inliner);
      stylesheets.push(inlined);
      return `<style${styleAttributes ?? ''}>${inlined}</style>`;
    },
  );

  // src / poster on any element, plus <script src>.
  html = html.replace(
    /\b(src|poster)\s*=\s*(["'])([^"']*)\2/gi,
    (whole, name: string, quote: string, reference: string) => {
      if (isExternalUrl(reference)) return whole;
      const uri = inliner.uri(resolvePath(entry, reference));
      return uri === null ? whole : `${name}=${quote}${uri}${quote}`;
    },
  );

  // url() inside inline style attributes.
  html = html.replace(/\bstyle\s*=\s*(["'])([^"']*)\1/gi, (whole, quote: string, css: string) => {
    if (!css.includes('url(')) return whole;
    return `style=${quote}${inlineCss(css, entry, inliner).replace(/"/g, '&quot;')}${quote}`;
  });

  return {
    html: injectShims(html),
    themeCss: stylesheets.join('\n'),
    missing: [...inliner.missing],
  };
}

/** Query strings and fragments address the same file inside an uploaded bundle. */
function localReference(reference: string): string {
  return reference.split(/[?#]/, 1)[0] ?? reference;
}

/** The shims have to run before anything the deck ships. */
function injectShims(html: string): string {
  const head = html.match(/<head\b[^>]*>/i);
  if (head?.index !== undefined) {
    const at = head.index + head[0].length;
    return html.slice(0, at) + SHIMS + html.slice(at);
  }
  return SHIMS + html;
}

function attribute(attributes: string, name: string): string | null {
  const match = attributes.match(new RegExp(`\\b${name}\\s*=\\s*(?:(["'])(.*?)\\1|([^\\s"'=<>\u0060]+))`, 'i'));
  return match?.[2] ?? match?.[3] ?? null;
}
