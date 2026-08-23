/**
 * A deck's own stylesheet, made safe to mount.
 *
 * This is what slides.com calls Custom CSS and reveal.js calls a theme, and
 * both of them hand it to the browser as written. openslides cannot: the deck
 * is a document, a document can come from anywhere — an import, a collaborator,
 * a shared link — and the canvas it styles sits inside an application with a
 * session cookie behind it. So every rule is rewritten to apply inside
 * `.os-stage` and nowhere else. A deck can restyle its own slides; it cannot
 * reach the toolbar, the library, or the sign-in page.
 *
 * A **pure string transform**, deliberately, and not CSSOM. `renderStandaloneHTML`
 * runs in Node where there is no stylesheet to parse, and the two renderers have
 * to emit byte-identical CSS or parity means nothing.
 */

/** Selectors that mean "the slide itself" in a reveal or slides.com theme. */
const ROOT_SELECTORS = new Set([
  ':root',
  'html',
  'body',
  '*',
  'section',
  '.reveal',
  '.slides',
  '.os-stage',
]);

/** At-rules whose body is a list of rules, and so has to be rewritten too. */
const NESTING_AT_RULES = new Set(['media', 'supports', 'layer', 'container', 'scope']);

/** At-rules that carry no selectors and are safe as they stand. */
const VERBATIM_AT_RULES = new Set(['font-face', 'keyframes', 'page', 'property', 'counter-style']);

export function scopeThemeCss(css: string): string {
  if (!css.trim()) return '';
  return scopeRules(stripComments(css));
}

/**
 * Comments are removed before anything else. A stray brace commented out would
 * otherwise close a block that is still open, and every rule after it would be
 * scoped as though it were at the top level — which is to say, not scoped.
 */
function stripComments(css: string): string {
  let out = '';
  let index = 0;

  while (index < css.length) {
    if (css.startsWith('/*', index)) {
      const end = css.indexOf('*/', index + 2);
      index = end === -1 ? css.length : end + 2;
      continue;
    }
    if (css[index] === '"' || css[index] === "'") {
      const end = endOfString(css, index);
      out += css.slice(index, end);
      index = end;
      continue;
    }
    out += css[index];
    index += 1;
  }

  return out;
}

function scopeRules(css: string): string {
  const out: string[] = [];
  let index = 0;

  while (index < css.length) {
    const open = findTopLevel(css, index, '{');
    const semicolon = findTopLevel(css, index, ';');

    // A statement with no block: `@import`, `@charset`, or a stray declaration.
    if (open === -1 || (semicolon !== -1 && semicolon < open)) {
      if (semicolon === -1) break;
      const statement = css.slice(index, semicolon).trim();
      // `@import` is the one that reaches the network from inside a document,
      // which is exactly what a deck must not be able to do.
      if (statement && !/^@(import|charset|namespace)\b/i.test(statement)) {
        out.push(`${statement};`);
      }
      index = semicolon + 1;
      continue;
    }

    const close = matchingBrace(css, open);
    const prelude = css.slice(index, open).trim();
    const body = css.slice(open + 1, close);
    index = close + 1;

    if (prelude.startsWith('@')) {
      const name = /^@([\w-]+)/.exec(prelude)?.[1]?.toLowerCase() ?? '';
      if (VERBATIM_AT_RULES.has(name)) out.push(`${prelude}{${body}}`);
      else if (NESTING_AT_RULES.has(name)) out.push(`${prelude}{${scopeRules(body)}}`);
      // Anything else is an at-rule this does not understand, and an at-rule it
      // does not understand is one it cannot promise to have scoped.
      continue;
    }

    const selector = scopeSelectorList(prelude);
    if (selector) out.push(`${selector}{${body}}`);
  }

  return out.join('\n');
}

export function scopeSelectorList(list: string): string {
  return splitTopLevel(list, ',')
    .map((selector) => scopeSelector(selector.trim()))
    .filter((selector) => selector !== '')
    .join(', ');
}

/**
 * One selector, rewritten to start at the slide.
 *
 * The reveal and slides.com shapes — `.reveal .slides section > h2`, `:root`,
 * `body` — all name the same box openslides calls `.os-stage`, so they are
 * rewritten to it rather than nested inside it, which would place every rule
 * one level too deep and match nothing.
 */
function scopeSelector(selector: string): string {
  if (selector === '') return '';

  // reveal's wrappers are not part of the selector's meaning here; the stage is
  // the slide, so `.reveal .slides section h2` is about `h2` inside the stage.
  const head = selector
    .replace(/^\.reveal(?![\w-])\s*>?\s*/, '')
    .replace(/^\.slides(?![\w-])\s*>?\s*/, '')
    .replace(/^section(?![\w-])\s*>?\s*/, '')
    .trim();

  // Nothing left means the selector named the slide and only the slide.
  if (head === '') return '.os-stage';

  // `:root::before`, `body:hover` — the root part is replaced, what qualifies it
  // is kept, so a theme's `::before` layer still lands on the slide.
  const rootMatch = /^(:root|html|body|section|\*)((?:::?[\w-]+(?:\([^)]*\))?)*)$/.exec(head);
  if (rootMatch) return `.os-stage${rootMatch[2] ?? ''}`;

  if (ROOT_SELECTORS.has(head)) return '.os-stage';
  if (head.startsWith('.os-stage')) return head;

  // A selector that reaches outside the slide cannot be scoped by prefixing —
  // `.os-stage :root` matches nothing, and pretending otherwise would leave a
  // rule that silently does nothing. Dropping it is the honest answer.
  if (/(^|[\s>+~])(:root|html|body)\b/.test(head)) return '';

  return `.os-stage ${head}`;
}

// ---------------------------------------------------------------------------
// a very small CSS scanner
// ---------------------------------------------------------------------------

function endOfString(css: string, start: number): number {
  const quote = css[start];
  let index = start + 1;
  while (index < css.length) {
    if (css[index] === '\\') index += 2;
    else if (css[index] === quote) return index + 1;
    else index += 1;
  }
  return css.length;
}

function findTopLevel(css: string, from: number, character: string): number {
  let index = from;
  let depth = 0;

  while (index < css.length) {
    const char = css[index];
    if (char === '"' || char === "'") {
      index = endOfString(css, index);
      continue;
    }
    if (char === '(') depth += 1;
    else if (char === ')') depth -= 1;
    else if (depth === 0 && char === character) return index;
    else if (depth === 0 && (char === '{' || char === '}')) return char === character ? index : -1;
    index += 1;
  }

  return -1;
}

function matchingBrace(css: string, open: number): number {
  let depth = 0;
  let index = open;

  while (index < css.length) {
    const char = css[index];
    if (char === '"' || char === "'") {
      index = endOfString(css, index);
      continue;
    }
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return index;
    }
    index += 1;
  }

  return css.length;
}

function splitTopLevel(value: string, separator: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let index = 0;

  while (index < value.length) {
    const char = value[index] ?? '';
    if (char === '"' || char === "'") {
      const end = endOfString(value, index);
      current += value.slice(index, end);
      index = end;
      continue;
    }
    if (char === '(' || char === '[') depth += 1;
    if (char === ')' || char === ']') depth -= 1;
    if (char === separator && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
    index += 1;
  }

  parts.push(current);
  return parts;
}
