/**
 * The deck stylesheet, as a string.
 *
 * Kept in TypeScript rather than a `.css` file on purpose: the string renderer
 * has to inline it into standalone HTML, the presentation engine injects it next
 * to reveal's own stylesheet, and the editor mounts it into the document. One
 * source, no bundler-specific `?raw` imports, and it works under Node in tests.
 *
 * Everything is scoped to `.os-stage` with two-class specificity so that a host
 * stylesheet — reveal's theme in particular — cannot reach in and change the
 * typography of one renderer but not the other.
 */
export const DECK_CSS = String.raw`
.os-stage {
  position: relative;
  overflow: hidden;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  font-size: 32px;
  line-height: 1.25;
  color: #0f172a;
  text-align: left;
  background: #ffffff;
}
.os-stage, .os-stage *, .os-stage *::before, .os-stage *::after {
  box-sizing: border-box;
}

.os-stage .os-el {
  position: absolute;
  transform-origin: 50% 50%;
}
.os-stage .os-el__inner {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  overflow: hidden;
}

/* --- text ---------------------------------------------------------------- */
.os-stage .os-text {
  white-space: normal;
  overflow-wrap: break-word;
}
/*
 * Matched as descendants rather than direct children, and wrapped in :where()
 * so the specificity stays put. The editing surface wraps the text in ProseMirror's own
 * elements, and typography that only reached direct children would make words
 * jump the moment you double-clicked them.
 */
.os-stage .os-text :where(h1, h2, h3, h4, h5, h6, p, ul, ol, blockquote, pre) {
  margin: 0 0 0.35em;
  font: inherit;
  color: inherit;
  letter-spacing: inherit;
  text-transform: none;
}
.os-stage .os-text :where(h1, h2, h3, h4, h5, h6, p, ul, ol, blockquote, pre):last-child {
  margin-bottom: 0;
}
.os-stage .os-text :where(h1, h2, h3, h4) { font-weight: 700; }
.os-stage .os-text :where(ul, ol) { padding-left: 1.2em; }
.os-stage .os-text li { margin: 0 0 0.2em; }
.os-stage .os-text a { color: inherit; text-decoration: underline; }
.os-stage .os-text strong { font-weight: 700; }
.os-stage .os-text em { font-style: italic; }

/*
 * Maths that could not be drawn — KaTeX absent, or the source unparseable past
 * even its own error rendering. Showing the LaTeX is the point: a blank space
 * loses the author's work without admitting to it.
 */
.os-stage .os-math--raw {
  font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
  color: #b91c1c;
  white-space: pre-wrap;
}
/*
 * KaTeX centres displayed maths. That is a sensible default for a document and
 * the wrong one for a slide, where the element already says how its contents
 * are aligned — "elementInnerStyle" writes "text-align" from "style.align", and
 * a centring rule inside the formula silently overrides it. Inheriting means an
 * equation sits where the rest of the text box sits.
 */
.os-stage .katex-display { text-align: inherit; }
.os-stage .katex-display > .katex { text-align: initial; }

/*
 * The editing surface draws a formula through TipTap's node view, which wraps
 * it in markup the rendered HTML does not have. Neutralising the wrapper is
 * what stops a formula shifting the moment somebody double-clicks the text.
 */
.os-stage .tiptap-mathematics-render {
  display: inline-block;
  padding: 0;
  margin: 0;
  background: none;
  border: 0;
  cursor: inherit;
}
.os-stage [data-type="block-math"] .tiptap-mathematics-render { display: block; }

/* --- media --------------------------------------------------------------- */
.os-stage .os-image__img,
.os-stage .os-video__el,
.os-stage .os-iframe__frame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}
.os-stage .os-image__img { object-fit: contain; }

/* --- code ---------------------------------------------------------------- */
.os-stage .os-code { justify-content: flex-start; }
.os-stage .os-code__pre {
  margin: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  font: inherit;
  font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
  line-height: 1.45;
  white-space: pre;
  color: #e2e8f0;
}
.os-stage .os-code__pre code { font: inherit; background: none; padding: 0; }

/*
 * Token colours live here rather than in a highlight.js theme file, because both
 * renderers load this stylesheet and only this stylesheet. A theme dropped into
 * one of them would show up as a parity failure.
 */
.os-stage .hljs-comment,
.os-stage .hljs-quote { color: #64748b; font-style: italic; }
.os-stage .hljs-keyword,
.os-stage .hljs-selector-tag,
.os-stage .hljs-literal,
.os-stage .hljs-type { color: #c084fc; }
.os-stage .hljs-string,
.os-stage .hljs-regexp,
.os-stage .hljs-meta .hljs-string { color: #86efac; }
.os-stage .hljs-number,
.os-stage .hljs-symbol,
.os-stage .hljs-bullet { color: #fbbf24; }
.os-stage .hljs-title,
.os-stage .hljs-title.function_,
.os-stage .hljs-section { color: #60a5fa; }
.os-stage .hljs-attr,
.os-stage .hljs-attribute,
.os-stage .hljs-variable,
.os-stage .hljs-property { color: #7dd3fc; }
.os-stage .hljs-built_in,
.os-stage .hljs-class .hljs-title { color: #f0abfc; }
.os-stage .hljs-meta,
.os-stage .hljs-punctuation { color: #94a3b8; }
.os-stage .hljs-emphasis { font-style: italic; }
.os-stage .hljs-strong { font-weight: 700; }

/* --- shapes -------------------------------------------------------------- */
.os-stage .os-shape { overflow: visible; }
.os-stage .os-shape__svg { display: block; }

/* Embedded content must not eat pointer events while editing. */
.os-stage--edit .os-iframe__frame,
.os-stage--edit .os-video__el { pointer-events: none; }
`;
