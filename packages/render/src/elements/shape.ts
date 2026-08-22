import { cssText, type StyleRecord } from '../style.ts';
import type { ElementHtmlRenderer } from './types.ts';

/**
 * Closed shapes are plain CSS boxes so that fill, stroke and radius behave
 * identically to every other element. Open shapes (line, arrow) need real
 * geometry, so they are inline SVG stretched to the frame — also identical in
 * both renderers, since the viewBox is the element's own logical size.
 */
export const shapeRenderer: ElementHtmlRenderer<'shape'> = {
  className: 'os-shape',

  innerStyle: (el): StyleRecord => {
    if (el.shape === 'ellipse') return { borderRadius: '50%' };
    if (el.shape === 'triangle') {
      return { clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)', border: undefined };
    }
    // Open shapes paint through the SVG, not the box.
    if (el.shape === 'line' || el.shape === 'arrow') {
      return { background: undefined, border: undefined };
    }
    return {};
  },

  innerHTML: (el) => {
    if (el.shape !== 'line' && el.shape !== 'arrow') return '';

    const stroke = el.style.stroke ?? el.style.fill ?? 'currentColor';
    const width = el.style.strokeWidth ?? 2;
    const head = el.shape === 'arrow' ? ` marker-end="url(#${el.id}-head)"` : '';
    const defs =
      el.shape === 'arrow'
        ? `<defs><marker id="${el.id}-head" viewBox="0 0 10 10" refX="9" refY="5" ` +
          `markerWidth="6" markerHeight="6" orient="auto-start-reverse">` +
          `<path d="M0,0 L10,5 L0,10 z" fill="${stroke}"/></marker></defs>`
        : '';

    return (
      `<svg class="os-shape__svg" viewBox="0 0 ${el.w} ${el.h}" preserveAspectRatio="none" ` +
      `style="${cssText({ width: '100%', height: '100%', overflow: 'visible' })}">${defs}` +
      `<line x1="0" y1="${el.h / 2}" x2="${el.w}" y2="${el.h / 2}" ` +
      `stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"${head}/></svg>`
    );
  },
};
