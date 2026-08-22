import { planSlide } from '@openslides/render';
import type { Deck, Slide } from '@openslides/schema';
import {
  useMemo,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { defaultElementViews, type ElementViewRegistry } from './elements/index.tsx';

/**
 * One slide, drawn at a given scale.
 *
 * Both the editing canvas and the sidebar thumbnails render through this, so a
 * thumbnail is the real slide rather than a picture of one — it cannot go stale,
 * needs no screenshot worker, and cannot disagree with what the canvas shows.
 * Everything it draws comes from `planSlide`, the same plan the HTML renderer
 * serialises for reveal.
 */
export interface StageViewProps {
  deck: Deck;
  slide: Slide;
  /** Logical-to-screen factor applied as a single CSS transform. */
  scale: number;
  elementViews?: ElementViewRegistry;
  selection?: readonly string[];
  editingElementId?: string | null;
  /** Collects element nodes for the transform layer; omitted for thumbnails. */
  registerNode?: (id: string) => (node: HTMLElement | null) => void;
  onStagePointerDown?: (event: ReactPointerEvent) => void;
  /** Double-click on empty stage — where a new text box goes. */
  onStageDoubleClick?: (event: ReactMouseEvent) => void;
  /** Double-click is how a text box is entered; the canvas decides what that means. */
  onElementDoubleClick?: (elementId: string) => void;
  className?: string;
  /**
   * Thumbnails must not run embedded content: a sidebar of twenty slides would
   * otherwise mount twenty iframes and start twenty videos.
   */
  inert?: boolean;
}

export function StageView({
  deck,
  slide,
  scale,
  elementViews = defaultElementViews,
  selection = [],
  editingElementId = null,
  registerNode,
  onStagePointerDown,
  onStageDoubleClick,
  onElementDoubleClick,
  className,
  inert = false,
}: StageViewProps) {
  const plan = useMemo(() => planSlide(slide, deck, { mode: 'edit' }), [slide, deck]);

  return (
    <div
      className={`os-stage-view${inert ? ' os-stage-view--inert' : ''}${className ? ` ${className}` : ''}`}
      style={{ width: deck.meta.width * scale, height: deck.meta.height * scale }}
    >
      <div
        className="os-stage-view__scaler"
        style={{
          width: deck.meta.width,
          height: deck.meta.height,
          transform: `scale(${scale})`,
          transformOrigin: '0 0',
        }}
      >
        <div
          className={plan.stage.className}
          style={plan.stage.style as CSSProperties}
          /* The renderer stamps this on the `<section>` it emits for reveal;
             the canvas draws the stage without that wrapper, so it carries the
             identity instead. It is what lets anything outside — a test, a
             person with the inspector open — say which slide is on screen. */
          data-slide-id={slide.id}
          onPointerDown={onStagePointerDown}
          onDoubleClick={onStageDoubleClick}
        >
          {plan.elements.map((elementPlan, index) => {
            const element = slide.elements[index];
            if (!element) return null;
            const View = elementViews[element.type];
            return (
              <div
                key={element.id}
                ref={registerNode?.(element.id)}
                className={elementPlan.frame.className}
                style={elementPlan.frame.style as CSSProperties}
                onDoubleClick={
                  onElementDoubleClick ? () => onElementDoubleClick(element.id) : undefined
                }
                {...elementPlan.frame.attrs}
              >
                <View
                  slideId={slide.id}
                  element={element as never}
                  plan={elementPlan}
                  selected={selection.includes(element.id)}
                  editing={editingElementId === element.id}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
