import sanitizeHtml from 'sanitize-html';

const REVEAL_DATA = /^(?:data-(?:background(?:-[\w-]+)?|transition|auto-animate|auto-animate-id|fragment-index|id|visibility|state|markdown|separator(?:-[\w-]+)?|line-numbers|trim|noescape|charset|os-[\w-]+))$/;

/**
 * One policy for imported, pasted, source-edited, presented and exported HTML.
 * Runtime scripts are application code, never deck content.
 */
export function sanitizeDeckHtml(value: string): string {
  return sanitizeHtml(value, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat([
      'section', 'aside', 'img', 'video', 'source', 'iframe', 'svg', 'g', 'path',
      'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'use',
      'pre', 'code', 'figure', 'figcaption', 'mark', 'del', 'ins', 'sub', 'sup',
    ]),
    disallowedTagsMode: 'discard',
    allowedAttributes: {
      '*': ['id', 'class', 'style', 'title', 'role', 'aria-*', 'data-*'],
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height', 'loading'],
      video: ['src', 'poster', 'controls', 'autoplay', 'loop', 'muted', 'playsinline'],
      source: ['src', 'type'],
      iframe: ['src', 'title', 'allow', 'sandbox', 'width', 'height'],
      svg: ['viewBox', 'width', 'height', 'fill', 'stroke', 'xmlns'],
      path: ['d', 'fill', 'stroke', 'stroke-width'],
      rect: ['x', 'y', 'width', 'height', 'rx', 'fill', 'stroke'],
      circle: ['cx', 'cy', 'r', 'fill', 'stroke'],
      ellipse: ['cx', 'cy', 'rx', 'ry', 'fill', 'stroke'],
      line: ['x1', 'x2', 'y1', 'y2', 'stroke'],
      polyline: ['points', 'fill', 'stroke'],
      polygon: ['points', 'fill', 'stroke'],
      text: ['x', 'y', 'fill'],
      code: ['data-line-numbers'],
    },
    allowedSchemes: ['http', 'https', 'mailto', 'data'],
    allowedSchemesByTag: { img: ['http', 'https', 'data'], source: ['http', 'https', 'data'] },
    allowProtocolRelative: false,
    exclusiveFilter(frame) {
      for (const key of Object.keys(frame.attribs)) {
        if (/^on/i.test(key)) delete frame.attribs[key];
        if (key.startsWith('data-') && !REVEAL_DATA.test(key) && !key.startsWith('data-os-')) {
          delete frame.attribs[key];
        }
      }
      return false;
    },
    transformTags: {
      iframe: (_tag, attrs) => ({
        tagName: 'iframe',
        attribs: {
          ...attrs,
          sandbox: 'allow-scripts allow-presentation',
          ...(attrs.allow ? { allow: attrs.allow } : null),
        },
      }),
      a: (_tag, attrs) => ({ tagName: 'a', attribs: { ...attrs, rel: 'noopener noreferrer' } }),
    },
  });
}

export function sanitizeThemeCss(value: string): string {
  return value
    .replace(/@import\s+[^;]+;?/gi, '')
    .replace(/url\(\s*(['"]?)\s*(?:javascript|vbscript):[^)]*\1\s*\)/gi, 'url("")')
    .replace(/expression\s*\([^)]*\)/gi, '');
}
