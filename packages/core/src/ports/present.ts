/**
 * The presentation-engine port.
 *
 * reveal.js is mounted behind this interface so that the editor never imports
 * it, never depends on its DOM lifecycle, and never fights its transform stack.
 * The engine is handed generated markup and given full control of its container.
 */
export interface PresentationEngine<TDocument = unknown> {
  mount(container: HTMLElement, deck: TDocument, options?: PresentOptions): Promise<PresentationHandle<TDocument>>;
}

export interface PresentOptions {
  /** Slide to open on. */
  slideIndex?: number;
  /** Fragment step within that slide. */
  fragmentIndex?: number;
  /** Chrome: arrows, progress bar, slide number. Off for parity screenshots. */
  controls?: boolean;
  progress?: boolean;
  slideNumber?: boolean;
  /** Bind keyboard navigation. Off when the engine is embedded in the editor. */
  keyboard?: boolean;
  /** Scale to fit the container rather than the viewport. */
  embedded?: boolean;
  /** Disable transitions — parity screenshots must not race an animation. */
  transitionsDisabled?: boolean;
}

export interface PresentationState {
  slideIndex: number;
  fragmentIndex: number;
}

export type PresentationEvent = 'ready' | 'slidechange';

export interface PresentationHandle<TDocument = unknown> {
  goTo(slideIndex: number, fragmentIndex?: number): void;
  next(): void;
  prev(): void;
  getState(): PresentationState;
  /** Re-render after the document changed, preserving the current position. */
  sync(deck: TDocument): void;
  on(event: PresentationEvent, listener: (state: PresentationState) => void): () => void;
  destroy(): void;
}
