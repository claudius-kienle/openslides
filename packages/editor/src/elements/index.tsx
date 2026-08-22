import type { ElementOfType, ElementType } from '@openslides/schema';
import type { ElementPlan } from '@openslides/render';
import type { CSSProperties, FC, ReactElement } from 'react';
import { useEditor, useUI } from '../context.tsx';
import { RichText } from '../text/RichText.tsx';

/**
 * How each element type is drawn on the editor canvas.
 *
 * Every entry receives a finished `ElementPlan` from `@openslides/render` — the
 * same plan the presentation renderer serialises — so a view's job is to place
 * markup, never to compute layout. Five of the six types therefore share one
 * implementation; only text differs, and only while it is being edited.
 *
 * The record is total: adding an element type to the schema breaks the build
 * here, in `elementHtmlRegistry`, and in the inspector registry — the three
 * places that genuinely need a decision.
 */
export interface ElementViewProps<T extends ElementType = ElementType> {
  slideId: string;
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

/**
 * Text renders exactly like every other element until you double-click it, at
 * which point the same box becomes a ProseMirror surface. Keeping the idle state
 * on the shared path is what keeps text inside the parity guarantee.
 */
export const TextElementView: FC<ElementViewProps<'text'>> = (props) => {
  const { plan, editing, slideId, element } = props;
  const { store, ui } = useEditor();
  const editingElementId = useUI((s) => s.editingElementId);
  const editingSelection = useUI((s) => s.editingSelection);

  if (!editing || editingElementId !== element.id) return <PlanElementView {...props} />;

  return (
    <div className={plan.inner.className} style={plan.inner.style as CSSProperties}>
      <RichText
        handle={store.textHandle(slideId, element.id)}
        editing
        select={editingSelection}
        onExit={() => ui.getState().setEditingElement(null)}
      />
    </div>
  );
};

export const defaultElementViews: ElementViewRegistry = {
  text: TextElementView,
  image: PlanElementView,
  shape: PlanElementView,
  code: PlanElementView,
  iframe: PlanElementView,
  video: PlanElementView,
};
