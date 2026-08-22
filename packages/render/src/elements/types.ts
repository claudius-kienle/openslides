import type { ElementOfType, ElementType } from '@openslides/schema';
import type { StyleRecord } from '../style.ts';

/**
 * How one element type turns into markup.
 *
 * The registry below is a *total* `Record<ElementType, …>`: adding a new element
 * type to the schema breaks the build here and in the editor's view registry,
 * which is exactly the reminder you want. Replacing how one type renders is a
 * single entry.
 */
export interface ElementHtmlRenderer<T extends ElementType = ElementType> {
  /** Class applied to the element's inner box, alongside `os-el__inner`. */
  className: string;
  /** Styles merged over `elementInnerStyle(el.style)`. */
  innerStyle?(el: ElementOfType<T>): StyleRecord;
  /** Markup placed inside the inner box. */
  innerHTML(el: ElementOfType<T>): string;
}

export type ElementHtmlRegistry = { [T in ElementType]: ElementHtmlRenderer<T> };

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

export function attrs(pairs: Record<string, string | number | boolean | undefined>): string {
  return Object.entries(pairs)
    .filter(([, v]) => v !== undefined && v !== false)
    .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${escapeHtml(String(v))}"`))
    .join('');
}
