import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Slide } from '@openslides/schema';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { useCommandContext, useDeck, useEditor, useUI } from '../context.tsx';
import { runCommand } from '../commands.ts';
import { StageView } from '../StageView.tsx';

/**
 * The slide list: add, duplicate, delete, reorder.
 *
 * Thumbnails are live `StageView` renders rather than screenshots — the same
 * component the canvas uses, at a smaller scale. Snapshot structural sharing
 * means editing one slide re-renders one thumbnail.
 */
const THUMBNAIL_WIDTH = 168;

export function SlideStrip() {
  const { store, ui, readOnly } = useEditor();
  const deck = useDeck();
  const context = useCommandContext();
  const currentSlideId = useUI((s) => s.currentSlideId);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const onDragEnd = ({ active, over }: DragEndEvent): void => {
    if (readOnly || !over || active.id === over.id) return;
    const from = deck.slides.findIndex((slide) => slide.id === active.id);
    const to = deck.slides.findIndex((slide) => slide.id === over.id);
    if (from < 0 || to < 0) return;
    store.apply([{ kind: 'slide.move', from, to }]);
  };

  return (
    <aside className="os-panel os-slides">
      <header className="os-panel__header">
        <span>Slides</span>
        {!readOnly && (
          <button type="button" title="New slide" onClick={() => runCommand('addSlide', context)}>
            <Plus size={14} />
          </button>
        )}
      </header>

      <div className="os-slides__list">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis]}
          onDragEnd={onDragEnd}
        >
          <SortableContext items={deck.slides.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            {deck.slides.map((slide, index) => (
              <SortableSlide
                key={slide.id}
                slide={slide}
                index={index}
                current={slide.id === currentSlideId}
                onSelect={() => ui.getState().setCurrentSlide(slide.id)}
              />
            ))}
          </SortableContext>
        </DndContext>

        {/*
          The end of the list is where you look when you want another slide, so
          that is where the second way to add one lives — the same command as the
          header button and ⌘⏎, just somewhere it can be found by accident.
        */}
        {!readOnly && (
          <button
            type="button"
            className="os-slides__add"
            onClick={() => runCommand('addSlide', context)}
          >
            <Plus size={14} /> New slide
          </button>
        )}
      </div>
    </aside>
  );
}

interface SortableSlideProps {
  slide: Slide;
  index: number;
  current: boolean;
  onSelect(): void;
}

function SortableSlide({ slide, index, current, onSelect }: SortableSlideProps) {
  const { readOnly } = useEditor();
  const deck = useDeck();
  const context = useCommandContext();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: slide.id,
  });

  const scale = THUMBNAIL_WIDTH / deck.meta.width;

  return (
    <div
      ref={setNodeRef}
      className={`os-slides__item${current ? ' is-current' : ''}${isDragging ? ' is-dragging' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      // After the spread, not before: dnd-kit's listeners include their own
      // `onPointerDown`, and an earlier prop of the same name would be silently
      // replaced — leaving slides that reorder but never open.
      onPointerDown={(event) => {
        onSelect();
        listeners?.onPointerDown?.(event);
      }}
    >
      <span className="os-slides__index">{index + 1}</span>

      {/* Thumbnails are inert: pointer events belong to the list item. */}
      <div className="os-slides__thumb" aria-hidden>
        <StageView deck={deck} slide={slide} scale={scale} inert />
      </div>

      <div className="os-slides__actions" hidden={readOnly}>
        <button
          type="button"
          title="Duplicate slide"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => {
            onSelect();
            runCommand('duplicateSlide', { ...context, slide });
          }}
        >
          <Copy size={12} />
        </button>
        <button
          type="button"
          title="Delete slide"
          disabled={deck.slides.length <= 1}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => runCommand('deleteSlide', { ...context, slide })}
        >
          <Trash2 size={12} />
        </button>
      </div>
    </div>
  );
}
