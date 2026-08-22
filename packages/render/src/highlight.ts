import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import go from 'highlight.js/lib/languages/go';
import xml from 'highlight.js/lib/languages/xml';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import yaml from 'highlight.js/lib/languages/yaml';

/**
 * Syntax highlighting, as part of rendering.
 *
 * It deliberately does *not* use reveal's highlight.js plugin: that would style
 * code in present mode only, and the editor would show something else — exactly
 * the drift the parity test exists to catch. Highlighting here means both
 * renderers emit the same tokens from the same call, and the colours live in
 * `deck.css` where both of them read it.
 *
 * The highlighter is a one-method port so the implementation can be swapped
 * (Shiki, for instance) without touching the element renderer.
 */
export interface Highlighter {
  /** Must return HTML-safe markup: implementations own their escaping. */
  highlight(code: string, language: string): string;
  supports(language: string): boolean;
}

/** Registered explicitly rather than via `highlight.js/lib/common`, which pulls in everything. */
const LANGUAGES = {
  bash,
  css,
  go,
  html: xml,
  java,
  javascript,
  json,
  python,
  rust,
  sql,
  typescript,
  xml,
  yaml,
} as const;

const ALIASES: Record<string, keyof typeof LANGUAGES> = {
  js: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  rs: 'rust',
  sh: 'bash',
  shell: 'bash',
  yml: 'yaml',
  htm: 'html',
};

for (const [name, definition] of Object.entries(LANGUAGES)) {
  hljs.registerLanguage(name, definition);
}

function resolve(language: string): string | undefined {
  const key = language.toLowerCase();
  const resolved = ALIASES[key] ?? key;
  return resolved in LANGUAGES ? resolved : undefined;
}

export const highlightJsHighlighter: Highlighter = {
  supports: (language) => resolve(language) !== undefined,
  highlight(code, language) {
    const resolved = resolve(language);
    if (!resolved) return '';
    return hljs.highlight(code, { language: resolved, ignoreIllegals: true }).value;
  },
};

let current: Highlighter = highlightJsHighlighter;

export function setHighlighter(highlighter: Highlighter): void {
  current = highlighter;
}

export function getHighlighter(): Highlighter {
  return current;
}
