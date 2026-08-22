import type { ElementOfType, ElementType } from '@openslides/schema';
import type { ElementPlan } from '@openslides/render';
import type { CSSProperties, FC, ReactElement } from 'react';

/**
 * How each element type is drawn on the editor canvas.
 *
 * Every entry receives a finished `ElementPlan` from `@openslides/render` — the
 * same plan the presentation renderer serialises — so a view's job is to place
 * markup, never to compute layout. That is why all six types can share one
 * implementation today: they differ only once a type needs interaction (text
 * gets a ProseMirror surface, image gets a cropper), and swapping one in means
 * replacing one entry in this record.
 *
 * The record is total: adding an element type to the schema breaks the build
 * here and in `elementHtmlRegistry`, which is exactly the reminder you want.
 */
export interface ElementViewProps<T extends ElementType = ElementType> {
  element: ElementOfType<T>;
  plan: ElementPlan;
  selected: boolean;
  editing: boolean;
}

export type ElementViewRegistry = { [T in ElementType]: FC<ElementViewProps<T>> };

/**
 * Draws the plan's inner markup as-is. Identical output to the HTML renderer,
 * because it is the same plan.
 */
export function PlanElementView<T extends ElementType>({ plan }: ElementViewProps<T>): ReactElement {
  return (
    <div
      className={plan.inner.className}
      style={plan.inner.style as CSSProperties}
      dangerouslySetInnerHTML={{ __html: plan.inner.html }}
    />
  );
}

export const defaultElementViews: ElementViewRegistry = {
  text: PlanElementView,
  image: PlanElementView,
  shape: PlanElementView,
  code: PlanElementView,
  iframe: PlanElementView,
  video: PlanElementView,
};
