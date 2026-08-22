import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { fragmentSteps, setFragmentOrderOps, type FragmentStep } from '@openslides/core';
import type { Slide } from '@openslides/schema';
import { GripVertical, X } from 'lucide-react';
import { runCommand } from '../commands.ts';
import { useCommandContext, useEditor } from '../context.tsx';

/**
 * The reveal order of a slide, as a list you can drag.
 *
 * The document stores `{ index, effect }` per element because that is what
 * reveal consumes; a person thinks "third thing to appear". `fragmentSteps` and
 * `setFragmentOrderOps` in `@openslides/core` translate between the two, and
 * renumber densely so this list never shows a gap.
 */
export function FragmentPanel({ slide }: { slide: Slide }) {
  const { store, ui } = useEditor();
  const steps = fragmentSteps(slide);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const onDragEnd = ({ active, over }: DragEndEvent): void => {
    if (!over || active.id === over.id) return;
    const from = steps.findIndex((step) => key(step) === active.id);
    const to = steps.findIndex((step) => key(step) === over.id);
    if (from < 0 || to < 0) return;

    const reordered = steps.slice();
    const [moved] = reordered.splice(from, 1);
    if (!moved) return;
    reordered.splice(to, 0, moved);

    store.apply(setFragmentOrderOps(slide, reordered));
  };

  if (steps.length === 0) {
    return (
      <section className="os-section">
        <h3>Fragments</h3>
        <p className="os-hint">
          Select an element and pick a fragment effect to reveal it step by step.
        </p>
      </section>
    );
  }

  return (
    <section className="os-section">
      <h3>Fragments</h3>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis]}
        onDragEnd={onDragEnd}
      >
        <SortableContext items={steps.map(key)} strategy={verticalListSortingStrategy}>
          {steps.map((step, position) => (
            <SortableStep
              key={key(step)}
              step={step}
              position={position}
              slide={slide}
              onSelect={() => ui.getState().setSelection(step.elementIds)}
            />
          ))}
        </SortableContext>
      </DndContext>
    </section>
  );
}

function SortableStep({
  step,
  position,
  slide,
  onSelect,
}: {
  step: FragmentStep;
  position: number;
  slide: Slide;
  onSelect(): void;
}) {
  const context = useCommandContext();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: key(step),
  });

  const elements = slide.elements.filter((el) => step.elementIds.includes(el.id));
  const effect = elements[0]?.fragment?.effect ?? '';

  return (
    <div
      ref={setNodeRef}
      className={`os-fragment${isDragging ? ' is-dragging' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      onClick={onSelect}
    >
      <span className="os-fragment__grip" {...attributes} {...listeners}>
        <GripVertical size={12} />
      </span>
      <span className="os-fragment__index">{position + 1}</span>
      <span className="os-fragment__label">
        {elements.map((el) => el.type).join(', ')}
        <em>{effect.replace(/-/g, ' ')}</em>
      </span>
      <button
        type="button"
        title="Remove from fragments"
        onClick={(event) => {
          event.stopPropagation();
          runCommand('removeFragment', { ...context, selection: step.elementIds });
        }}
      >
        <X size={11} />
      </button>
    </div>
  );
}

/** Steps have no identity of their own, so they are keyed by their members. */
function key(step: FragmentStep): string {
  return step.elementIds.join('+');
}
