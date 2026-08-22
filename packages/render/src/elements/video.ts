import { attrs, type ElementHtmlRenderer } from './types.ts';

export const videoRenderer: ElementHtmlRenderer<'video'> = {
  className: 'os-video',
  innerHTML: (el) =>
    `<video class="os-video__el"${attrs({
      src: el.src,
      poster: el.poster,
      autoplay: el.autoplay,
      loop: el.loop,
      muted: el.muted,
      controls: el.controls,
      playsinline: true,
    })}></video>`,
};
