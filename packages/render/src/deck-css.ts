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
.os-stage .os-text > * {
  margin: 0 0 0.35em;
  font: inherit;
  color: inherit;
  letter-spacing: inherit;
  text-transform: none;
}
.os-stage .os-text > *:last-child { margin-bottom: 0; }
.os-stage .os-text h1,
.os-stage .os-text h2,
.os-stage .os-text h3,
.os-stage .os-text h4 { font-weight: 700; }
.os-stage .os-text ul,
.os-stage .os-text ol { padding-left: 1.2em; }
.os-stage .os-text li { margin: 0 0 0.2em; }
.os-stage .os-text a { color: inherit; text-decoration: underline; }
.os-stage .os-text strong { font-weight: 700; }
.os-stage .os-text em { font-style: italic; }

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

/* --- shapes -------------------------------------------------------------- */
.os-stage .os-shape { overflow: visible; }
.os-stage .os-shape__svg { display: block; }

/* Embedded content must not eat pointer events while editing. */
.os-stage--edit .os-iframe__frame,
.os-stage--edit .os-video__el { pointer-events: none; }
`;
