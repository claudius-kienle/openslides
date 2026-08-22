# openslides

An open-source, collaborative visual editor for [reveal.js](https://revealjs.com) decks.

Round one retired the project's biggest architectural risk — **a slide built in
the editor must be pixel-identical when reveal.js presents it** — and put every
third-party dependency behind a boundary we own. Round two made the editor able
to author a deck.

Neither is asserted: `tests/parity.spec.ts` screenshots the two renderers and
reports **0.0000% of pixels differ**, and `tests/authoring.spec.ts` builds a deck
from an empty document through the interface, then presents it and steps its
fragments.

## Running it

Everything goes through [pixi](https://pixi.sh), which provides Node and pnpm:

```bash
pixi run dev        # http://localhost:5173
pixi run test       # unit tests (vitest)
pixi run test:e2e   # browser tests, including the parity check (playwright)
pixi run typecheck
pixi run build
```

Three routes:

| Route | What it is |
| --- | --- |
| `#/edit` | The editor. `?deck=<name>` picks a deck, `?empty` starts blank, `?fresh` makes it throwaway. |
| `#/present` | The same stored deck through reveal.js — what you just authored, not a fixture. |
| `#/parity` | Both stacked, with difference blending — identical pixels go black. |

## Architecture

Dependencies point one way, and every library sits behind a boundary we own:

```
schema      plain-JSON document types + zod        (zod only)
  ↑
core        op vocabulary, geometry, port          (no dependencies at all)
  ↑
render      layout plan → styles + HTML + deck.css (no React, no reveal)
  ↑                    ↑                      ↑
store-yjs           present                editor
(Yjs adapter)  (reveal.js adapter)   (React, moveable, selecto)
                       ↑
                    apps/web — routing and shell only
```

No package imports from one below it in that list; that rule is encoded in each
`package.json`'s dependencies, so a violation shows up as a missing dependency
rather than a lint warning.

### The four seams

| Seam | Interface we own | Today's adapter | Cost to replace |
| --- | --- | --- | --- |
| Document state / CRDT | `DeckStore` (`packages/core/src/ports/store.ts`) | `packages/store-yjs` | one package |
| Presentation engine | `PresentationEngine` (`packages/core/src/ports/present.ts`) | `packages/present` → reveal.js | one package |
| Element types | three total `Record<ElementType, …>` registries | `render/elements`, `editor/elements`, `editor/panels/inspector` | add a key; TypeScript points at every site |
| Rich text | `TextHandle` (`packages/core/src/ports/store.ts`) | TipTap in `editor/text/RichText.tsx` | one component |
| Syntax highlighting | `Highlighter` (`packages/render/src/highlight.ts`) | highlight.js | one adapter |
| Direct manipulation | `<TransformLayer>`, `<MarqueeLayer>` | react-moveable, react-selecto | two components |

**`DeckStore`** is the important one. Reads are plain-JSON snapshots, writes are
`DeckOp[]`, and nothing CRDT-shaped crosses the boundary. `applyOpsToDeck` in
`packages/core` defines what each op means, and
`packages/store-yjs/src/yjs-store.test.ts` asserts the Yjs implementation agrees
with it op for op — that equivalence is what makes "replaceable" a fact rather
than an intention. Adding real-time collaboration is attaching a provider to
`store.doc`; it does not change a line above the port.

**Parity by construction.** `packages/render` computes one layout plan per
element. The HTML renderer serialises it; the React canvas spreads it onto a
`div`. There is no second implementation to keep in sync, and both load the same
`deck.css` through the same `mountDeckStyles()`.

Two things that are easy to get wrong and are therefore pinned down: reveal is
configured `center: false` (its vertical centring silently breaks absolute
positioning), and slide backgrounds are painted as ordinary CSS rather than
through reveal's `data-background-*` layer, which is scaled differently from the
slide itself.

## What the editor does

Insert all six element types; drag, resize and rotate with snapping; marquee and
group selection; group/ungroup, align, distribute, z-order, lock, nudge;
copy/paste/duplicate; a slide sidebar with drag-reordering and **live
thumbnails** (real `StageView` renders, not screenshots); an inspector for
geometry, appearance and per-type properties; per-slide transitions,
backgrounds and speaker notes; rich text via TipTap on double-click; fragments
with a drag-to-reorder panel; auto-animate pairing across slides; and
syntax-highlighted code.

Three things worth knowing about how that is built:

**One command table.** `packages/editor/src/commands.ts` defines every action
once — label, shortcut, `enabled`, `run`. The keyboard handler, context menu,
toolbar and inspector all read from it, so a menu item cannot quietly do
something different from the shortcut beside it.

**The op vocabulary did not grow.** Everything above is expressed in the nine ops
already in `packages/core/src/ops.ts`: grouping and fragments are
`element.patch`, transitions and backgrounds are `slide.patch`, paste is a batch
of `element.insert`. Authoring logic lives in `packages/core` as pure functions
over a slide (`groups.ts`, `align.ts`, `clipboard.ts`, `fragments.ts`) and is
tested by applying the ops it emits.

**Highlighting is part of rendering, not a reveal plugin.** reveal's highlight.js
plugin would style code in present mode only — exactly the drift the parity test
exists to catch — so `packages/render/src/highlight.ts` is a one-method
`Highlighter` port both renderers call, with token colours in `deck.css`.

## What is not here yet

The Hocuspocus server, presence and cursors, comments, revision history, auth
and teams, a deck library, share links, media upload, PDF and static-bundle
export, import, themes, vertical slides, Docker Compose, CI.

The seams they attach to already exist: `store.doc` for a network provider,
`TextHandle.native` for `y-prosemirror`, `renderStandaloneHTML` for the offline
bundle, and three total element registries for new element types.

One known rough edge: while a text box is focused TipTap owns undo, so the
document sees the whole editing session as a single step. `y-prosemirror` is
what fixes that properly, and it is a change inside `packages/store-yjs`.

## Licence

[AGPL-3.0-only](./LICENSE). reveal.js itself remains MIT.
