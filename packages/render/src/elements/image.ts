import { cssText } from '../style.ts';
import { attrs, type ElementHtmlRenderer } from './types.ts';

export const imageRenderer: ElementHtmlRenderer<'image'> = {
  className: 'os-image',
  innerHTML: (el) =>
    `<img class="os-image__img"${attrs({
      src: el.src,
      alt: el.alt ?? '',
      draggable: 'false',
      style: cssText({ objectFit: el.fit }),
    })}>`,
};
