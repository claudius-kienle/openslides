# openslides

An open-source, collaborative visual editor for [reveal.js](https://revealjs.com) decks.

This is round one of the prototype. It exists to retire the project's biggest
architectural risk — **a slide built in the editor must be pixel-identical when
reveal.js presents it** — and to put every third-party dependency behind a
boundary we own, so any one of them can be replaced later.

Both are verified, not asserted: `tests/parity.spec.ts` screenshots the two
renderers and currently reports **0.0000% of pixels differ**.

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
| `#/edit` | The editor. Persists to IndexedDB; `#/edit?fresh` for a throwaway document. |
| `#/present` | The same deck through reveal.js. |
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
| Element types | two total `Record<ElementType, …>` registries | `render/elements`, `editor/elements` | add a key; TypeScript points at every site |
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

## What is not here yet

Slide sidebar, inspector panel, rich-text editing (TipTap), image upload, the
Hocuspocus server, presence and cursors, auth, exports, Docker Compose, CI.
Text elements render from stored HTML but cannot yet be edited.

The pieces those will attach to already exist: `TextHandle` for collaborative
text, `store.doc` for a network provider, and the element registries for new
element types.

## Licence

[AGPL-3.0-only](./LICENSE). reveal.js itself remains MIT.
