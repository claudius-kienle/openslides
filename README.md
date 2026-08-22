<h1 align="center">
  <img src="./docs/banner.jpg" alt="openslides" width="880">
</h1>

An open-source, collaborative visual editor for [reveal.js](https://revealjs.com) decks.

Round one retired the project's biggest architectural risk — **a slide built in
the editor must be pixel-identical when reveal.js presents it** — and put every
third-party dependency behind a boundary we own. Round two made the editor able
to author a deck. Round three made two people able to author it at once.

None of it is asserted on trust: `tests/parity.spec.ts` screenshots the two
renderers and reports **0.0000% of pixels differ**, `tests/authoring.spec.ts`
builds a deck from an empty document through the interface, then presents it and
steps its fragments, and `tests/collaboration.spec.ts` runs two browsers against
a real server — including taking one offline, editing on both sides, and
reconnecting.

## Running it

Everything goes through [pixi](https://pixi.sh), which provides Node and pnpm:

```bash
pixi run dev        # http://localhost:5173
pixi run collab     # the collaboration server, on ws://127.0.0.1:1234
pixi run test       # unit tests (vitest)
pixi run test:e2e   # browser tests, including the parity check (playwright)
pixi run typecheck
pixi run build
```

For collaboration, run `pixi run collab` beside `pixi run dev` and open
`#/edit?collab` in two windows. The editor works with the server down — it is
just no longer shared — so starting it is optional.

Three routes:

| Route | What it is |
| --- | --- |
| `#/edit` | The editor. `?deck=<name>` picks a deck, `?empty` starts blank, `?fresh` makes it throwaway, `?collab` joins the room of that deck (`?collab=<room>` names one). |
| `#/present` | The same stored deck through reveal.js — what you just authored, not a fixture. |
| `#/parity` | Both stacked, with difference blending — identical pixels go black. |

## Architecture

Dependencies point one way, and every library sits behind a boundary we own:

```
schema      plain-JSON document types + zod        (zod only)
  ↑
core        op vocabulary, geometry, ports         (no dependencies at all)
  ↑
render      layout plan → styles + HTML + deck.css (no React, no reveal)
  ↑                    ↑                      ↑
store-yjs           present                editor
(Yjs + provider) (reveal.js adapter)  (React, moveable, selecto)
  ↖________________ richtext ______________↗
     ProseMirror schema ↔ HTML, defined once and used by both
                       ↑
                    apps/web — routing and shell only

apps/collab  Hocuspocus + SQLite: a relay with a database and no application
             logic. No package imports it; the browser reaches it over a socket.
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
| Rich text | `TextHandle` (`packages/core/src/ports/store.ts`) | TipTap + y-prosemirror in `editor/text/RichText.tsx`, schema in `packages/richtext` | one component and one package |
| Presence | `PresencePort` (`packages/core/src/ports/presence.ts`) | Yjs awareness in `store-yjs/src/presence.ts` | one file |
| Syntax highlighting | `Highlighter` (`packages/render/src/highlight.ts`) | highlight.js | one adapter |
| Direct manipulation | `<TransformLayer>`, `<MarqueeLayer>` | react-moveable, react-selecto | two components |

**`DeckStore`** is the important one. Reads are plain-JSON snapshots, writes are
`DeckOp[]`, and nothing CRDT-shaped crosses the boundary. `applyOpsToDeck` in
`packages/core` defines what each op means, and
`packages/store-yjs/src/yjs-store.test.ts` asserts the Yjs implementation agrees
with it op for op — that equivalence is what makes "replaceable" a fact rather
than an intention. Real-time collaboration was added by attaching a provider to
`store.doc` and nothing else: not one line above the port changed.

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
with a drag-to-reorder panel; auto-animate pairing across slides;
syntax-highlighted code; and, in a shared room, collaborators' avatars, their
selections and their cursors.

The chrome is shaped the way people already expect a slide editor to be shaped,
because a first-time user should not have to be told anything:

- **A contextual formatting row** under the toolbar — block level, bold/italic/
  underline/strike/code, links, alignment, lists — that follows the caret. Rich
  text existed a round earlier, but the only way to reach it was to guess that
  ⌘B worked inside a text box.
- **Text, Image and Shape are buttons**, not entries in a menu called "Insert".
- **An empty slide says so** and offers to put something on it.
- **Every icon has a tooltip carrying its shortcut**, and `?` opens a sheet
  generated from the command table — so the shortcuts teach themselves and the
  sheet cannot go stale.
- The application's own header carries the deck's name and a **Present** button.
  There is no navigation bar: `#/parity` is a test harness and no longer the
  second link a user sees.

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

**The chrome is unstyled primitives plus plain CSS.** Menus, tooltips, dialogs,
toolbars and toggle groups are Radix, which is where keyboard navigation, focus
trapping and ARIA roles come from — none of that is worth hand-rolling, and all
of it is worth having. What Radix does not bring is styling, which matters here:
`packages/editor` ships plain CSS so that embedding it does not oblige the host
to run a particular stylesheet toolchain. That rules out Tailwind-based component
kits for the editor itself, whatever they do for the shell around it.

**Highlighting is part of rendering, not a reveal plugin.** reveal's highlight.js
plugin would style code in present mode only — exactly the drift the parity test
exists to catch — so `packages/render/src/highlight.ts` is a one-method
`Highlighter` port both renderers call, with token colours in `deck.css`.

## Collaborating

The document has been a CRDT since the first commit, so this round was mostly
about connecting things that already fit.

**Text is the interesting half.** A text element's content is a `Y.XmlFragment`,
bound straight to ProseMirror, so two people typing in one box merge per
character rather than per save. `html` is *derived* from that fragment on read
(`packages/richtext`), which is why `packages/render` did not change at all and
cannot go stale. Documents written before this round are converted once, on load,
by `store-yjs/src/migrate.ts` — transiently, idempotently, and tested before it
was ever run against real text.

**Selections and cursors travel outside the document.** They go over Yjs
awareness, behind `PresencePort`. Putting them in the CRDT is the classic
collaborative-editor bug: one person's marquee syncs to everybody and lands in
everybody's undo stack.

**Undo stays one stack.** y-prosemirror will happily create a second
`Y.UndoManager` for the text box if it is not handed the document's, and it
*destroys* whichever one it is given when its view unmounts — so it gets a
disposable handle (`editor/text/undo-handle.ts`) rather than the real thing. Both
mistakes have the same symptom: undo works inside a text box and nowhere else.

**The network is optional.** `whenReady` waits for IndexedDB, never for the
socket, so the editor opens and edits with the server down and catches up when it
returns. `store-yjs/src/local-first.test.ts` holds that line.

Identity is anonymous for now — a name and colour in `localStorage` — and the
server checks a shared `COLLAB_TOKEN`, or warns loudly that it is open. Both are
one function away from real accounts.

## What is not here yet

Comments, revision history, auth and teams, a deck library, share links, media
upload, PDF and static-bundle export, import, themes, vertical slides, Docker
Compose, CI.

The seams they attach to already exist: `apps/collab/src/auth.ts` for sessions
and membership, `renderStandaloneHTML` for the offline bundle, and three total
element registries for new element types.

[**ROADMAP.md**](./ROADMAP.md) lists all of it as checkboxes, each one named
with the seam it hangs off — along with what is already done, and the debts this
codebase knows it owes.

## Licence

[AGPL-3.0-only](./LICENSE). reveal.js itself remains MIT.
