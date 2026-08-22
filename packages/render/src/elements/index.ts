import { codeRenderer } from './code.ts';
import { iframeRenderer } from './iframe.ts';
import { imageRenderer } from './image.ts';
import { shapeRenderer } from './shape.ts';
import { textRenderer } from './text.ts';
import type { ElementHtmlRegistry } from './types.ts';
import { videoRenderer } from './video.ts';

export const elementHtmlRegistry: ElementHtmlRegistry = {
  text: textRenderer,
  image: imageRenderer,
  shape: shapeRenderer,
  code: codeRenderer,
  iframe: iframeRenderer,
  video: videoRenderer,
};

export * from './types.ts';
