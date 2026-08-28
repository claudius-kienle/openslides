/**
 * reveal.js ships no type declarations, so this file states exactly which parts
 * of its API the engine adapter depends on. Keeping the surface this small is
 * deliberate: it is the whole contract that a replacement engine would have to
 * satisfy, and it is visible in one screen.
 */
declare module 'reveal.js' {
  export interface RevealOptions {
    width?: number;
    height?: number;
    margin?: number;
    center?: boolean;
    embedded?: boolean;
    controls?: boolean;
    progress?: boolean;
    slideNumber?: boolean;
    keyboard?: boolean;
    hash?: boolean;
    transition?: string;
    backgroundTransition?: string;
    [option: string]: unknown;
  }

  export interface RevealIndices {
    h: number;
    v: number;
    f?: number;
  }

  export default class Reveal {
    constructor(element: HTMLElement, options?: RevealOptions);
    initialize(): Promise<void>;
    destroy(): void;
    sync(): void;
    slide(h: number, v?: number, f?: number): void;
    next(): void;
    prev(): void;
    getIndices(): RevealIndices;
    on(type: string, listener: (event: unknown) => void): void;
    off(type: string, listener: (event: unknown) => void): void;
  }
}

declare module 'reveal.js/plugin/highlight/highlight.esm.js' { const plugin: unknown; export default plugin; }
declare module 'reveal.js/plugin/math/math.esm.js' { const plugin: { KaTeX: unknown }; export default plugin; }
declare module 'reveal.js/plugin/notes/notes.esm.js' { const plugin: unknown; export default plugin; }
