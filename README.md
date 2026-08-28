# openslides

An open-source, collaborative visual editor for Reveal.js presentations.

The document is Reveal-compatible HTML. Slides are collaborative `Y.XmlElement<section>` trees; the editor manipulates their real DOM representation and Reveal.js presents the same markup. There is no private slide/element schema and no parallel presentation renderer.

## Run

```bash
pixi run dev        # web app on http://localhost:5173
pixi run collab     # collaboration/API server on port 1234
pixi run start      # production build and server
pixi run typecheck
pixi run test
pixi run test:e2e
pixi run build
```

Copy `.env.example` to `.env` for accounts and deployment settings.

## Document architecture

```text
Y.Doc
├── meta: Y.Map
├── themeCss: Y.Text
└── slides: Y.XmlFragment
    └── <section data-os-slide-id="…">
        ├── <div data-os-id="…">…</div>
        ├── <img data-os-id="…">
        └── <aside class="notes">…</aside>
```

- Reveal attributes represent fragments, transitions, backgrounds, notes, vertical slides and auto-animate directly.
- Top-level slide children are visual objects. Their position, size and rotation are ordinary inline CSS.
- Yjs provides collaborative XML/text changes, IndexedDB persistence, offline editing and shared undo.
- Imported safe HTML is preserved rather than classified into application-specific element types.
- Executable markup is removed before editing, presenting or generating files.

## Editor

The editor follows familiar Google Slides interaction patterns: menus and formatting toolbar at the top, slide filmstrip on the left, canvas in the center, notes below and optional Format options on the right. Selection, marquee, drag, resize, rotate, grouping, z-order, keyboard nudging and focus-sensitive commands act directly on HTML objects.

Developer mode exposes the selected slide's `<section>` source. Saving sanitizes and commits it as one Yjs transaction; a stale editor refuses to overwrite a remotely changed slide.

## Presentation

`@openslides/present` mounts sanitized slide HTML into Reveal.js and uses the official notes, highlight and KaTeX math plugins. Reveal runtime mutations are never written back to the authored Y.Xml tree.

## Server storage

SQLite stores accounts, deck listings, membership, invitations and asset authorization metadata. Deck content and bytes live on disk:

```text
.data/decks/<deck-id>/
├── document.yjs       # authoritative collaborative state
├── index.html         # generated runnable Reveal mirror
├── theme.css          # generated mirror
└── assets/<asset-id>
```

Generated files are output mirrors. Editing them on disk does not modify the live deck and later saves may overwrite them.

## Packages

- `packages/document`: HTML/Y.Xml conventions, sanitization, serialization and DOM reconciliation
- `packages/store-yjs`: collaborative document, IndexedDB, provider and presence
- `packages/editor`: object-centric React editor operating on HTML/Y.Xml
- `packages/present`: Reveal.js adapter and official plugins
- `packages/import`: bundle reading, asset inlining and source-preserving Reveal import
- `packages/core`: small host-facing ports for presentation, presence and assets
- `apps/web`: routes, accounts and application shell
- `apps/collab`: Hocuspocus, filesystem persistence, SQLite authorization and assets

Licensed AGPL-3.0-only. Reveal.js remains MIT.
