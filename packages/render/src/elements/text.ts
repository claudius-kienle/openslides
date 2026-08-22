import type { ElementHtmlRenderer } from './types.ts';

export const textRenderer: ElementHtmlRenderer<'text'> = {
  className: 'os-text',
  // Rich text is stored as HTML produced by our own editor. When untrusted decks
  // become importable this is the one place that needs a sanitiser.
  innerHTML: (el) => el.html,
};
