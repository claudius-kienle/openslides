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

### The chrome pass

- [x] Contextual formatting row following the caret
- [x] Text / Image / Shape as buttons; the rest one menu away
- [x] Empty slide states that offer to fill themselves
- [x] Tooltips carrying shortcuts; `?` sheet generated from the command table
- [x] Application header with deck name and Present; developer nav removed

### Round 4 — accounts

- [x] Magic-link sign-in (Better Auth), no passwords anywhere
- [x] Decks that belong to an account, with a library at `#/decks`
- [x] Sharing by address, including addresses with no account yet
- [x] Roles — owner, editor, viewer — enforced on the socket *and* in the editor
- [x] HMAC tickets bound to one deck, minted per connection
- [x] `Mailer` port: SMTP for real, a spool file for development and tests
- [x] A landing page at the root, and sign-in required for every deck route —
      with the deck you were headed for remembered across the mail
- [x] Offline: an opened deck reopens from its local copy when the server is away
- [x] `tests/accounts.spec.ts`: two accounts, one deck — the invited one watches,
      cannot write, is promoted, and a third is not told the deck exists

### Round 5 — a usable MVP

Three things have to work before any of the rest is worth having: a deck can be
written, it can be written by several people at once, and it can be presented.

- [x] The document socket follows the page's origin, and `/collab` is proxied
      the way `/api` already was — two machines collaborate with nothing
      configured. Before it, a second PC dialled its own localhost and silently
      edited a private copy
- [x] One origin to deploy to: `pixi run start` serves the built application,
      the API and the socket from one process
- [x] Presenting starts on the slide you were editing, and a co-author's typing
      no longer makes the projected deck blink
- [x] A keyboard path onto the canvas: `T` for a text box already waiting for
      the words, Enter or F2 to edit one, Tab to walk the elements, click away
      to finish
- [x] The keys people press first — ⌘S, ⌘0 and ⌘±, ↑/↓ between slides, F5 to
      present, ⌘B/⌘I outside a box, ⌘K inside one
- [x] A canvas that scrolls and pans, so zooming past "fit" shows the slide
      instead of cropping it
- [x] A clipboard that leaves the tab: copy in one window, paste in another,
      and text from anywhere becomes a text box
- [x] Images as files — picked, dropped or pasted — stored per deck on the
      server, readable by exactly the people the deck is readable by, and put
      through sharp on the way in: decoded rather than trusted, scaled if
      enormous, and stripped of the EXIF a camera writes
- [x] `tests/shortcuts.spec.ts` builds a slide without a mouse;
      `tests/presenting.spec.ts` presents from slide three;
      `tests/images.spec.ts` drops a picture, presents it, and watches a
      stranger fail to fetch it

### Maths

- [x] LaTeX as a first-class part of the document: `InlineMath` and `BlockMath`
      in `packages/richtext`, the split slides.com settled on
- [x] A `MathRenderer` port both renderers call, so a formula is identical in
      the canvas and the presentation — reveal's own maths plugin rejected for
      the reason its highlight plugin already was
- [x] `meta.mathMacros`: a deck's private preamble travels with the deck
- [x] KaTeX's stylesheet scoped to `.os-stage` with its faces embedded, so a
      standalone export still opens from `file://` — and loaded lazily, so a
      deck with no formulas never downloads 364 kB of them

## Next

### Getting a deck out of the browser

Today a deck lives in one browser profile plus, optionally, one collab server.
That is the sharpest remaining limit.

- [ ] **PDF export.** `renderStandaloneHTML` already produces the document
      reveal needs; this is a print stylesheet and a headless run, not a second
      renderer.
- [ ] **Static bundle export.** Same entry point, plus `deck.css` and assets
      inlined — a folder that opens offline with no server. Uploaded images are
      server URLs, so this now has files to copy as well as CSS to inline.
- [~] **Import.** Existing reveal HTML, by rendering the deck in a sandboxed
      frame and measuring it — geometry lives in a deck's CSS, not its markup,
      so parsing cannot find it. Shipped: `#/import` in the library, taking a
      `.zip`, a single HTML file or pasted markup, with the pictures uploaded
      into the deck's assets, the slide master hoisted to the deck, and a report
      of what did not survive. What is left is carrying the deck's fonts, which
      needs an `@font-face` written into `meta.themeCss`. Markdown is
      untouched.
- [ ] **Share links.** A room name plus a capability token; `apps/collab`
      already checks a token on connect.

### Accounts, continued

- [ ] **Anonymous share links.** A signed link that opens one deck read-only
      with no account at all — the "send it to the room" case that an
      invitation by address does not cover.
- [ ] **Teams.** Membership is per deck today. An organisation is a second
      table and a second place to resolve a role, not a new idea.
- [ ] **Profile.** A person can be renamed only by the local part of their
      address; there is no screen for changing it or for choosing a colour.
- [ ] **A way back to the account-free editor.** Removing local decks made the
      product coherent and cost a demo: there is now nothing to show someone
      without asking for their email address.
- [ ] **Duplicating a deck**, and moving a local deck into an account.
- [ ] **Server-side awareness validation**, so a peer cannot claim a name that
      is not theirs.
- [ ] **A second factor**, for anyone who wants one — the magic link is a
      bearer token in an inbox.

### Media and content

- [~] **Themes.** Shipped: `meta.master`, the background stack every slide is
      painted on unless it says otherwise, and `meta.themeCss`, the deck's own
      stylesheet — slides.com's Custom CSS — rewritten by `scopeThemeCss` to
      apply inside `.os-stage` and nowhere else. Both are edited in the
      inspector with nothing selected. What is left is a *named* palette and
      type scale, which is also what fixes a smaller thing: a new text box takes
      the deck's default colour, which on a dark slide background can be
      invisible until somebody sets it by hand.
- [ ] **Slide masters / layouts.** Placeholder-driven new slides, so "Title and
      body" is one click rather than two text boxes and a guess.
- [ ] **Vertical slides.** reveal supports them; the schema currently models a
      flat sequence.
- [ ] **Tables and charts** as element types. Three registries, one new key
      each; TypeScript points at every site.
- [ ] **Unreferenced images.** Deleting the element that showed one leaves the
      file on disk; only deleting the deck frees anything. A sweep needs to read
      the document, which is the first thing that would make the server look
      inside a deck — so it wants deciding rather than doing.

### Collaboration, continued

- [ ] **Comments.** Anchored to an element, resolved or open. They are *not*
      document content — the same argument that put presence on awareness
      applies, but comments must persist, so they need their own map.
- [ ] **Revision history.** Yjs keeps the update log; the missing parts are
      periodic named snapshots and a UI for reading one without loading it.
- [ ] **Session-aware disconnects.** A demoted collaborator keeps the rights of
      the connection they already hold until it drops; only the next ticket is
      smaller. Closing their sockets on a role change is the fix.
- [ ] **Faster disconnect detection.** `tests/collaboration.spec.ts` documents
      why the offline window is not asserted on: Hocuspocus notices a dead
      socket only after `messageReconnectTimeout` (30 s), and lowering it would
      disconnect idle rooms. An application-level ping fixes it properly.
- [ ] **Follow mode.** Presence already carries the peer's slide; this is
      subscribing to it.

### Audience interaction

Both of these need something the product does not have yet: a way for someone
who is *not* a member of a deck to reach a presentation while it is running —
an anonymous share link, plus a presentation session that knows which slide is
live. And neither votes nor questions are document content. They have to
persist, and they must never land in a collaborator's undo stack, which is the
argument already made for comments: their own table on the server, not a place
in the CRDT.

- [ ] **Polls.** The poll itself is one more key in the three element
      registries, holding a question and its options — the tallies are not in
      the deck. Presenting draws the element, the audience votes from the link,
      and the counts arrive over the socket that already exists.
- [ ] **Q&A during presentations.** Not an element at all: an overlay in
      present mode and a queue in the session, with a moderation view for
      whoever is speaking. It needs the audience channel and nothing from the
      document.

### Operations

- [ ] **CI.** `typecheck`, `test`, `test:e2e` on every push. All three are
      already single commands.
- [ ] **Lint and format.** There is no linter in `pixi.toml` yet.
- [ ] **Docker Compose.** `apps/collab` plus a built `apps/web` behind one
      command, with `COLLAB_TOKEN` and a mounted SQLite volume.
- [ ] **Backups for `apps/collab`.** One SQLite file, WAL mode — the operation
      is well understood, it just is not written down.

### Debts worth paying

- [ ] **Present opens the slide before last, occasionally.** The header's
      Present link takes its slide from a prop that travels editor UI store →
      effect → route state → header, so a click on a thumbnail followed
      immediately by a click on Present can use the previous slide.
      `tests/presenting.spec.ts` catches it about one run in six. The fix is for
      the link to resolve the slide when it is clicked rather than to render a
      href from lagging state.
- [ ] **Restructure the inspector** as Google Slides' "Format options" rather
      than a flat field list, now that the format bar covers the common cases.
- [ ] **Drop the redundant "1 selected" line** in the inspector's ARRANGE
      section.
- [ ] **Accessibility pass.** Radix brings roles and focus management to the
      chrome, and Tab now walks the canvas — what is left is the rest of it:
      announcing a selection, and a screen-reader account of what a slide holds.
- [ ] **Mobile and tablet.** Currently unconsidered — the editor assumes a
      pointer and a wide window.
