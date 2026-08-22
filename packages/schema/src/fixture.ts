import type { Deck } from './deck.ts';
import { createDeck, createElement, createSlide } from './defaults.ts';

/**
 * The example deck, which is also the parity fixture.
 *
 * Every element here exists to catch a specific class of coordinate or styling
 * drift between the editor canvas and reveal.js: rotation about the centre,
 * fractional coordinates, elements bleeding past the canvas edge, vertical
 * alignment inside a box, borders and radii (which must not inflate the box),
 * and a slide background — plus a highlighted code block, whose tokens are the
 * likeliest thing to be styled in one renderer and not the other. If the two
 * renderers blend cleanly on this deck, they agree about all of it.
 *
 * What it *says*, though, is written for the person who opens it: somebody
 * starting from the example deck should find a deck, not a test artefact
 * explaining the project's rendering strategy back to them. The geometry is the
 * instrument; the words are not, and changing them costs the test nothing.
 *
 * Ids are stable and human-readable so screenshot diffs stay reproducible.
 */

/** Inline so the fixture never touches the network — parity runs offline. */
const SWATCH_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
       <rect width="200" height="200" fill="#0f172a"/>
       <circle cx="100" cy="100" r="70" fill="none" stroke="#38bdf8" stroke-width="8"/>
       <path d="M40 160 L100 40 L160 160 Z" fill="#38bdf8" opacity="0.35"/>
     </svg>`,
  );

export function createFixtureDeck(): Deck {
  return createDeck({
    meta: { title: 'Example deck', transition: 'fade' },
    slides: [
      createSlide({
        id: 'sl_parity_1',
        background: { type: 'gradient', gradient: 'linear-gradient(135deg,#1e1b4b,#0f172a 60%)' },
        notes: 'Speaker notes live here — they show in the presenter view, never on the slide.',
        elements: [
          createElement('shape', {
            id: 'el_band',
            x: -40,
            y: 96,
            w: 1360,
            h: 4,
            shape: 'rect',
            style: { fill: '#38bdf8' },
          }),
          createElement('text', {
            id: 'el_title',
            x: 96,
            y: 128,
            w: 720,
            h: 140,
            html: '<h1>Make a slide</h1>',
            style: { color: '#f8fafc', fontSize: 76, fontWeight: 700, align: 'left', valign: 'middle' },
          }),
          createElement('text', {
            id: 'el_sub',
            x: 96.5,
            y: 276.5,
            w: 720,
            h: 96,
            html: '<p>Double-click any text to edit it. Drag it anywhere you like.</p>',
            style: { color: '#94a3b8', fontSize: 28, lineHeight: 1.35, align: 'left', valign: 'top' },
          }),
          createElement('shape', {
            id: 'el_rotated',
            // Grouped with the swatch below: `groupId` must stay invisible to
            // both renderers, which is what makes it safe in the parity fixture.
            groupId: 'grp_parity',
            x: 900,
            y: 150,
            w: 260,
            h: 180,
            rotation: -12,
            shape: 'rect',
            opacity: 0.9,
            style: { fill: '#312e81', stroke: '#818cf8', strokeWidth: 3, radius: 18 },
          }),
          createElement('image', {
            id: 'el_swatch',
            groupId: 'grp_parity',
            x: 940,
            y: 380,
            w: 200,
            h: 200,
            rotation: 8,
            src: SWATCH_SVG,
            alt: 'Example image',
            fit: 'contain',
          }),
          createElement('text', {
            id: 'el_bleed',
            x: 96,
            y: 620,
            w: 480,
            h: 60,
            html: '<p>Press ? for everything the keyboard can do</p>',
            style: { color: '#64748b', fontSize: 22, align: 'left', valign: 'bottom' },
          }),
          createElement('shape', {
            id: 'el_ellipse',
            x: 600,
            y: 470,
            w: 160,
            h: 160,
            shape: 'ellipse',
            style: { fill: 'transparent', stroke: '#f472b6', strokeWidth: 6 },
          }),
        ],
      }),
      createSlide({
        id: 'sl_parity_2',
        background: { type: 'color', color: '#0b1120' },
        notes: 'Code blocks are highlighted the same way here and in the presentation.',
        elements: [
          createElement('text', {
            id: 'el_center',
            x: 240,
            y: 80,
            w: 800,
            h: 90,
            html: '<h2>Show some code</h2>',
            style: { color: '#e2e8f0', fontSize: 44, fontWeight: 600, align: 'center', valign: 'middle' },
          }),
          createElement('code', {
            id: 'el_code',
            x: 240,
            y: 210,
            w: 800,
            h: 300,
            language: 'ts',
            code: [
              'export function greet(name: string) {',
              "  return `Hello, ${name}`;",
              '}',
              '',
              "greet('everyone');",
            ].join('\n'),
            style: { fill: '#111827', radius: 12, fontSize: 22, padding: 20 },
          }),
          createElement('text', {
            id: 'el_footer',
            x: 240,
            y: 560,
            w: 800,
            h: 60,
            html: '<p>openslides</p>',
            style: { color: '#475569', fontSize: 20, align: 'right', valign: 'middle' },
          }),
        ],
      }),
    ],
  });
}
