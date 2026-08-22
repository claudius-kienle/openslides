import { attrs, type ElementHtmlRenderer } from './types.ts';

export const iframeRenderer: ElementHtmlRenderer<'iframe'> = {
  className: 'os-iframe',
  innerHTML: (el) =>
    `<iframe class="os-iframe__frame"${attrs({
      src: el.src,
      allow: el.allow,
      loading: 'lazy',
      referrerpolicy: 'no-referrer',
    })}></iframe>`,
};
