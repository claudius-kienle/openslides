/**
 * Everything needed to stop reveal.js from interfering with the deck's own
 * layout. It lives here, not in `deck.css`, because it is a fact about the
 * presentation engine — swapping the engine should not leave stray rules behind.
 *
 * Injected *before* `DECK_CSS` so the deck's typography still wins.
 */
export const REVEAL_OVERRIDES_CSS = String.raw`
/* Reveal pads and centres its sections; the deck positions its own elements. */
.reveal .slides > section,
.reveal .slides > section > section {
  padding: 0;
  width: 100%;
  height: 100%;
  top: 0 !important;
  text-align: left;
}
.reveal .slides { text-align: left; }
.reveal .os-stage { position: relative; }
/* Reveal's own chrome must not sit inside the logical canvas. */
.reveal .slides section .os-el { pointer-events: auto; }
`;
