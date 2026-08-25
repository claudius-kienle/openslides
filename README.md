<h1 align="center">
  <img src="./docs/banner.jpg" alt="openslides" width="880">
</h1>

An open-source, collaborative visual editor for [reveal.js](https://revealjs.com) decks.

Round one retired the project's biggest architectural risk — **a slide built in
the editor must be pixel-identical when reveal.js presents it** — and put every
third-party dependency behind a boundary we own. Round two made the editor able
to author a deck. Round three made two people able to author it at once. Round
four made a deck belong to someone. Round five went looking for the reasons it
was not yet usable, and fixed them: two machines could not actually collaborate,
presenting always started at slide one, the canvas could not be reached from the
keyboard, and there was no way to put a picture you owned on a slide.

None of it is asserted on trust: `tests/parity.spec.ts` screenshots the two
renderers and reports **0.0000% of pixels differ**, `tests/authoring.spec.ts`
builds a deck from an empty document through the interface, then presents it and
steps its fragments, `tests/collaboration.spec.ts` runs two browsers against a
real server — including taking one offline, editing on both sides, and
reconnecting — `tests/accounts.spec.ts` signs two people in through the real
magic-link flow and checks that the invited one can watch a deck, cannot change
it, and that a third person is not even told it exists, `tests/shortcuts.spec.ts`
builds a slide without touching the mouse, `tests/presenting.spec.ts` presents
from the slide the editor was on, and `tests/images.spec.ts` drops a picture onto
a slide, presents it, and watches a stranger holding its URL get a 404.

## Compatibility is a feature

openslides presents *through* reveal.js, and it is an open-source alternative to
slides.com. Both of those are commitments rather than descriptions: where a
question has already been answered well by either, the answer is copied rather
than reinvented, and where they disagree with this codebase's own rules, the
disagreement is written down.

| | reveal.js | slides.com | here |
| --- | --- | --- | --- |
| Maths | `RevealMath.KaTeX`, `$…$` in the markup | a Math block **and** inline maths in text | inline and block KaTeX nodes, drawn by a render-time port |
| Macros | `Reveal.initialize({ katex: { macros } })` | KaTeX options | `meta.mathMacros`, travelling with the deck |
| Text colour | any inline HTML | a colour control writing inline `style` | `TextStyle` + `Color` marks |
| Repeated artwork | a theme stylesheet on `section` | a deck theme, plus Custom CSS | `meta.master`, a stack of background layers every slide inherits |
| Deck stylesheet | `dist/theme/*.css`, applied globally | per-deck Custom CSS | `meta.themeCss`, rewritten to apply inside `.os-stage` and nowhere else |

**Where reveal is followed exactly**: the document a deck renders to is the
`<section>` list reveal expects, `renderStandaloneHTML` emits a deck reveal can
run on its own, and the parity test exists to keep the editor honest about it.

**Where it deliberately is not**: reveal's *plugins* are rejected on principle.
`RevealMath.KaTeX` and reveal's highlight plugin both run on `Reveal.ready`, so
they style the presentation and not the editor — a formula would render when
projected and show as `$\frac{a}{b}$` while being written. Both are therefore
render-time ports (`packages/render/src/math.ts`, `highlight.ts`) that *both*
renderers call. This is the single rule that makes "0.0000% of pixels differ"
survive contact with new features.

**Where a document cannot be trusted**: a deck's stylesheet is data, and this
one has an application around it. `scopeThemeCss` in `packages/render` rewrites
every selector to apply inside `.os-stage` — `:root`, `body` and
`.reveal .slides section` all name the slide, everything else is nested inside
it, `@import` is dropped, and a selector that insists on reaching the page
around the canvas is dropped rather than quietly neutered. It is a pure string
transform, not CSSOM, because `renderStandaloneHTML` runs in Node and both
renderers must emit the same bytes. It is re-applied on every mount rather than
trusted to have happened at import, so it cannot be bypassed by writing to the
document directly.

**What this buys, concretely**: slides.com exports a `.zip` of `index.html`, its
custom CSS and a `lib/` folder. That is exactly the shape the importer reads.

## Running it

Everything goes through [pixi](https://pixi.sh), which provides Node and pnpm:

```bash
pixi run dev        # http://localhost:5173
pixi run collab     # server on port 1234; creates .env + AUTH_SECRET on first run
pixi run start      # the whole product on one port: built app + server
pixi run test       # unit tests (vitest)
pixi run test:e2e   # browser tests, including the parity check (playwright)
pixi run typecheck
pixi run build
```

For development both processes are needed: copy `.env.example` to `.env`, then
run `pixi run collab` beside `pixi run dev`. Every deck belongs to an account, so
the server is where decks live — though an *open* deck keeps working when it goes
away.

**The socket is not configured anywhere.** The browser derives it from the page
it was served by — `ws(s)://<this host>/collab`, proxied to the server in
development exactly as `/api` already is. That is what makes a second machine
work: a hard-coded `127.0.0.1` is correct on the machine running the server and,
on anybody else's, is *their* localhost, which fails quietly and leaves them
editing a private copy of a deck they think they are sharing. `pixi run start`
serves the built application from the server process, so a deployment is one
origin and one command.

With no `SMTP_*` configured the server runs a development mailer: sign-in links
are printed to its log and written to `.data/mail/`, so you can sign in on a
laptop with no mail server anywhere in sight.

To open it from another machine on the same network, set `BETTER_AUTH_URL` to
the laptop's address — a sign-in link is built against it, and one pointing at
`localhost` sends the visitor to themselves. Nothing else needs setting.

| Route | What it is |
| --- | --- |
| `#/` | The landing page — what this is, and a way in. Signed in, it steps aside for your library. |
| `#/signin` | One email field. There is no password. |
| `#/decks` | Your library: decks you own and decks other people have shared with you. |
| `#/edit?id=…` | The editor, on a deck that belongs to an account. |
| `#/present?id=…&slide=n` | The same deck through reveal.js, starting on the slide you were editing — and following further edits live. |
| `#/parity` | **Development only.** Both renderers stacked, with difference blending — identical pixels go black. It is the instrument `tests/parity.spec.ts` photographs, and a built application does not include it. |

Everything except the first three requires a session, and says so by sending you
to sign in and then *back to where you were going* — following a link to a deck
somebody shared should end at that deck, not at a library you have to search.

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

apps/collab  Hocuspocus + SQLite + Better Auth: a relay, a database, and the
             smallest amount of application logic that lets it refuse someone —
             who owns a deck, who was invited to it, and which images belong to
             it. It still knows nothing about slides. No package imports it; the
             browser reaches it over a socket and a small HTTP API, and in
             production it serves the built application from the same origin.
```

No package imports from one below it in that list; that rule is encoded in each
`package.json`'s dependencies, so a violation shows up as a missing dependency
rather than a lint warning.

**The mark is one file.** `apps/web/public/logo.svg` is the logo from the banner
above, traced — every edge in it is a least-squares fit of the pixels along that
edge, because the drawing is in perspective and nothing in it is level. It is
the tab icon, it is what the header draws, and `apps/web/scripts/icons.mjs`
generates every raster beside it — `favicon.ico`, the touch and launcher icons,
the link-preview card — from it and the banner. Those are committed rather than
built: the browser wants them before any bundle runs. Run `pnpm icons` in
`apps/web` after changing the mark.

### The four seams

| Seam | Interface we own | Today's adapter | Cost to replace |
| --- | --- | --- | --- |
| Document state / CRDT | `DeckStore` (`packages/core/src/ports/store.ts`) | `packages/store-yjs` | one package |
| Presentation engine | `PresentationEngine` (`packages/core/src/ports/present.ts`) | `packages/present` → reveal.js | one package |
| Element types | three total `Record<ElementType, …>` registries | `render/elements`, `editor/elements`, `editor/panels/inspector` | add a key; TypeScript points at every site |
| Rich text | `TextHandle` (`packages/core/src/ports/store.ts`) | TipTap + y-prosemirror in `editor/text/RichText.tsx`, schema in `packages/richtext` | one component and one package |
| Presence | `PresencePort` (`packages/core/src/ports/presence.ts`) | Yjs awareness in `store-yjs/src/presence.ts` | one file |
| Accounts | `onAuthenticate` + the deck API (`apps/collab/src/auth/`) | Better Auth, magic links | one directory |
| Mail | `Mailer` (`apps/collab/src/mail.ts`) | nodemailer over SMTP | one function |
| Image storage | `ImageUploader` (`packages/core/src/ports/assets.ts`) | `apps/collab/src/assets.ts` — sharp, per deck on disk | one function |
| Syntax highlighting | `Highlighter` (`packages/render/src/highlight.ts`) | highlight.js | one adapter |
| Mathematics | `MathRenderer` (`packages/render/src/math.ts`) | KaTeX, and TipTap's nodes in `packages/richtext` | one adapter |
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
copy/paste/duplicate through the system clipboard, so a second window and the
rest of the desktop are in it too; a slide sidebar with drag-reordering and
**live thumbnails** (real `StageView` renders, not screenshots); an inspector for
geometry, appearance and per-type properties; per-slide transitions, backgrounds
and speaker notes; a **slide master** — the background every slide is painted on
unless it says otherwise, editable once for the whole deck, layer by layer — and
the deck's own **custom CSS**; rich text via TipTap; images picked, dropped or pasted as
files — decoded, scaled if enormous, and re-encoded on the way in, which is what
strips the coordinates a phone writes into a photograph; fragments with a drag-to-reorder panel; auto-animate pairing across
slides; syntax-highlighted code; **mathematics**, inline in a sentence or displayed on
its own line, written as LaTeX and drawn by KaTeX in the canvas and the
presentation from the same call; a canvas that zooms, scrolls and pans; and, in a
shared room, collaborators' avatars, their selections and their cursors.

**It can be driven from the keyboard.** `T` makes a text box that is already
waiting for the words; Enter or F2 opens the selected one and clicking away
finishes it; Tab walks the elements in the order they are drawn; the arrows nudge
a selection and move between slides when there is none; ⌘0 and ⌘± zoom; F5
presents from the slide you are on. The `?` sheet lists all of it, because the
sheet is generated from the same table the keys are bound from.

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

**Maths is stored as LaTeX and drawn twice from one call.** A formula is a node
in the rich-text schema carrying its source and nothing else —
`<span data-latex="x^2" data-type="inline-math">`. TipTap draws it with KaTeX
while a text box is being edited; everywhere else `packages/render` draws it,
through the `MathRenderer` port, from the same string. The document therefore
never holds rendered markup, which is what keeps an author's own notation
intact and what lets the same deck re-render at a different size. A deck's
private preamble is deck data — `meta.mathMacros` — because a shorthand belongs
to the document that uses it, not to the product; expanding macros on the way
in would silently rewrite what somebody wrote. If KaTeX is unavailable, or the
source will not parse, the LaTeX is shown in red rather than lost.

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

## Accounts and sharing

Every deck belongs to an account, and sign-in is a magic link and nothing else. No password to hash, leak, reset or
support — and, the reason it was chosen over the alternatives, **inviting a
stranger and signing them in are the same flow**: you share a deck with an
address, they get one mail, and the deck is waiting for them when they follow
it. `deck_invites` holds the invitation until an account exists for that
address; `claimInvites` turns it into a membership on the way in.

Sharing sends a message either way — the person with an account is told a deck
arrived, and the person without one is told, in a sentence, what following the
link will ask of them. What it does *not* contain is a sign-in token: an
invitation may be read days after it is sent, and a link that signs in whoever
opens it is a heavier thing to put in somebody's mailbox than a link to a page
that asks who they are.

Better Auth owns the session, the token lifetime and the rate limit, over the
same `node:sqlite` handle the documents use — one database, one file, no second
driver. Swapping it out is one directory.

**Authorisation happens twice, and it has to.** The HTTP API mints a
short-lived, HMAC-signed *ticket* naming one deck and one role; the socket
verifies the signature and marks a viewer's connection `readOnly`, so Hocuspocus
discards anything it sends. The editor *also* refuses to change a read-only
document — not as the security boundary, but because a viewer handed a working
interface would watch their work vanish on the next reload. The ticket is bound
to a single deck: without that, a ticket for a deck you own would open every
other deck on the server.

**Rooms come in two kinds, governed differently on purpose.** `deck:<id>` is an
owned deck and always needs a ticket. Anything else is an ad-hoc room with no
owner and no guest list, which the application no longer opens but the server
still serves: open, or gated by a shared `COLLAB_TOKEN`. Keeping the two apart
is what lets the socket have one rule per namespace instead of one rule with an
exception in it.

**Local-first survived the login.** A deck is still a CRDT in this browser's
IndexedDB, so an open deck keeps working when the server goes away — and the
role is remembered per deck, which means a reload while offline reopens the
local copy instead of bouncing you to a sign-in page that cannot answer. The
header says `Offline` while that is what is happening. It is not a security
decision: the socket is what enforces a role, and the socket is not connected.

## Importing an existing deck

**Import** sits beside **New deck** in the library. It takes a `.zip` — the
shape slides.com exports — a single self-contained HTML file, or markup pasted
straight in, which is all slides.com's own import accepts. What comes out is a
real deck: a row in the library, its pictures in the deck's own assets, and its
document on the server.

**The idea it rests on:** a reveal deck keeps its geometry in CSS, not in
markup. In the deck this was built against, only 114 boxes across 109 slides
carry inline coordinates; everything else is placed by rules like
`section > h2 { position: absolute; left: calc(var(--title-x) + …) }`. A markup
parser sees `<h2>Administrative</h2>` and learns nothing. So the importer
renders the deck in a browser and measures it — which is general, works on a
theme nobody here has seen, and means what was measured is what gets stored.
It is also more than slides.com's own importer manages, which "inspects the
markup" and leaves you to paste the CSS and re-upload the images by hand.

**The deck runs on an opaque origin.** It is a stranger's JavaScript, and
`apps/collab/src/assets.ts` already refuses SVG uploads for a smaller version of
the same risk. The measuring frame is therefore `sandbox="allow-scripts"`
*without* `allow-same-origin`, so it cannot reach the session cookie or this
document — which means the parent cannot read it either, so the measuring
happens inside and returns over `postMessage`, and every asset is inlined as a
`data:` URI because `blob:` URLs do not cross an opaque origin.

The probe that runs in there is a dumb DOM walker: it posts JSON and makes no
decisions. Everything else — what becomes an element, what its style is, what
cannot be represented — is plain TypeScript in `packages/import/src/classify.ts`,
where a recorded measurement is a unit-test fixture and no browser is needed.

Imported text goes through `normaliseHTML`, which round-trips it through the
document's own ProseMirror schema. That is a whitelist rather than a filter, so
a `<script>`, an `onerror` or a `javascript:` href does not survive it — which
is what lets `packages/render` keep writing `el.html` out unescaped.

Every import ends with a report of what did not survive — text frozen at the
size the original fitted it to, a drawn diagram with no equivalent, a LaTeX
macro whose definition did not come along. A silent lossy import is worse than a
loud one.

**The slide master comes across.** A theme paints its logos and rules by
layering backgrounds on the section, so the importer keeps the stack as a stack
— `meta.master`, hoisted out of whichever background most slides share, which
turns "change the logo on seventy slides" into one edit. Slides that genuinely
differ keep their own, and a slide that painted nothing gets an explicit `none`
so it does not acquire chrome it never had. The theme's *text* — a footer
caption, a slide number — arrives as locked elements read from `::before` and
`::after`: per-slide data rather than a CSS counter, because a deck that dropped
its hidden slides on the way here numbers its fortieth section "57".

Still to do: fonts. A face the original loaded is not loaded here, so imported
text falls back — the deck's `themeCss` is where an `@font-face` belongs, and
nothing puts one there yet.

## What is not here yet

Comments, revision history, teams and organisations above per-deck membership,
anonymous share links, a speaker view, PDF and static-bundle export, named
themes, vertical slides, Docker Compose, CI.

The seams they attach to already exist: `renderStandaloneHTML` for the offline
bundle, three total element registries for new element types, and the deck API
for anything that needs to know who someone is. Export has one new obligation:
an uploaded image is a URL on the server, so a bundle has files to copy as well
as CSS to inline.

A magic link is a bearer token in an inbox: whoever reads the mail is the user.
That is the accepted trade of the method, mitigated by a ten-minute single-use
token and a rate limit, and the reason a second factor is a later round rather
than never. Presence names are still asserted by the client — the server
authorises the connection, not the contents of an awareness update.

[**ROADMAP.md**](./ROADMAP.md) lists all of it as checkboxes, each one named
with the seam it hangs off — along with what is already done, and the debts this
codebase knows it owes.

## Licence

[AGPL-3.0-only](./LICENSE). reveal.js itself remains MIT.
