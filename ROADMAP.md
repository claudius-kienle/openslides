# Roadmap

What is built, what is next, and — for each unbuilt thing — the seam it attaches
to. Nothing here is a promise about dates; the order below is roughly the order
in which each item stops being optional for a real user.

## Shipped

### Round 1 — parity and boundaries

- [x] Plain-JSON document schema with zod validation (`packages/schema`)
- [x] Op vocabulary, geometry and ports with no dependencies (`packages/core`)
- [x] One layout plan per element, serialised twice — HTML and React — from the
      same code (`packages/render`)
- [x] reveal.js behind `PresentationEngine` (`packages/present`)
- [x] Yjs behind `DeckStore`, asserted op-for-op against `applyOpsToDeck`
- [x] `tests/parity.spec.ts`: **0.0000% of pixels differ** between editor and
      presentation

### Round 2 — authoring

- [x] All six element types insertable; drag, resize, rotate with snapping
- [x] Marquee and group selection; group/ungroup, align, distribute, z-order,
      lock, nudge; copy/paste/duplicate
- [x] Slide sidebar with drag-reordering and live thumbnails
- [x] Inspector for geometry, appearance and per-type properties
- [x] Per-slide transitions, backgrounds, speaker notes
- [x] Fragments with a drag-to-reorder panel; auto-animate pairing
- [x] Rich text on double-click; syntax-highlighted code
- [x] One command table driving keyboard, context menu, toolbar and inspector
- [x] `tests/authoring.spec.ts`: a deck built from an empty document, presented,
      fragments stepped

### Round 3 — collaboration

- [x] Hocuspocus relay with SQLite persistence (`apps/collab`)
- [x] ProseMirror bound to a `Y.XmlFragment`; `html` derived on read
      (`packages/richtext`)
- [x] Presence — avatars, remote selections, remote cursors — behind
      `PresencePort`, outside the document
- [x] One undo stack across canvas and text
- [x] Local-first: `whenReady` waits for IndexedDB, never for the socket
- [x] One-time, idempotent migration of pre-CRDT text
- [x] `tests/collaboration.spec.ts`: two browsers, one taken offline, both
      editing, then reconnected

### Since — the chrome pass

- [x] Contextual formatting row following the caret
- [x] Text / Image / Shape as buttons; the rest one menu away
- [x] Empty slide states that offer to fill themselves
- [x] Tooltips carrying shortcuts; `?` sheet generated from the command table
- [x] Application header with deck name and Present; developer nav removed

## Next

### Getting a deck out of the browser

Today a deck lives in one browser profile plus, optionally, one collab server.
That is the sharpest remaining limit.

- [ ] **PDF export.** `renderStandaloneHTML` already produces the document
      reveal needs; this is a print stylesheet and a headless run, not a second
      renderer.
- [ ] **Static bundle export.** Same entry point, plus `deck.css` and assets
      inlined — a folder that opens offline with no server.
- [ ] **Import.** Markdown and existing reveal HTML into `DeckOp[]`. Anything
      that produces ops needs no new document concepts.
- [ ] **Share links.** A room name plus a capability token; `apps/collab`
      already checks a token on connect.

### Accounts and teams

- [ ] **Real sessions.** `apps/collab/src/auth.ts` is one function —
      `onAuthenticate` — and currently compares a shared secret. Replacing it
      with session lookup touches nothing else.
- [ ] **Membership and per-deck permissions**, including read-only viewers.
- [ ] **Named identity.** Presence is anonymous — a name and colour in
      `localStorage` (`apps/web/src/identity.ts`). It becomes real by reading
      the session instead.
- [ ] **A deck library.** Listing, renaming, deleting and duplicating decks.
      Needs a server-side index; the browser only ever knows its own decks.

### Media and content

- [ ] **Image upload.** Images are URLs today. Needs storage, a size budget, and
      a decision about whether assets travel in the bundle export.
- [ ] **Themes.** A named palette and type scale applied per deck, resolved in
      `packages/render` so both renderers stay identical by construction.
- [ ] **Slide masters / layouts.** Placeholder-driven new slides, so "Title and
      body" is one click rather than two text boxes and a guess.
- [ ] **Vertical slides.** reveal supports them; the schema currently models a
      flat sequence.
- [ ] **Tables and charts** as element types. Three registries, one new key
      each; TypeScript points at every site.

### Collaboration, continued

- [ ] **Comments.** Anchored to an element, resolved or open. They are *not*
      document content — the same argument that put presence on awareness
      applies, but comments must persist, so they need their own map.
- [ ] **Revision history.** Yjs keeps the update log; the missing parts are
      periodic named snapshots and a UI for reading one without loading it.
- [ ] **Faster disconnect detection.** `tests/collaboration.spec.ts` documents
      why the offline window is not asserted on: Hocuspocus notices a dead
      socket only after `messageReconnectTimeout` (30 s), and lowering it would
      disconnect idle rooms. An application-level ping fixes it properly.
- [ ] **Follow mode.** Presence already carries the peer's slide; this is
      subscribing to it.

### Operations

- [ ] **CI.** `typecheck`, `test`, `test:e2e` on every push. All three are
      already single commands.
- [ ] **Lint and format.** There is no linter in `pixi.toml` yet.
- [ ] **Docker Compose.** `apps/collab` plus a built `apps/web` behind one
      command, with `COLLAB_TOKEN` and a mounted SQLite volume.
- [ ] **Backups for `apps/collab`.** One SQLite file, WAL mode — the operation
      is well understood, it just is not written down.

### Debts worth paying

- [ ] **Restructure the inspector** as Google Slides' "Format options" rather
      than a flat field list, now that the format bar covers the common cases.
- [ ] **Drop the redundant "1 selected" line** in the inspector's ARRANGE
      section.
- [ ] **Accessibility pass.** Radix brings roles and focus management to the
      chrome; the canvas itself is still mouse-first and has no keyboard path to
      selecting an element.
- [ ] **Mobile and tablet.** Currently unconsidered — the editor assumes a
      pointer and a wide window.
