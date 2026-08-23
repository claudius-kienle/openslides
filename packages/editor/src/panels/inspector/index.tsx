import { expandSelection } from '@openslides/core';
import type { Element } from '@openslides/schema';
import { useCurrentSlide, useUI } from '../../context.tsx';
import { FragmentPanel } from '../FragmentPanel.tsx';
import { elementInspectors } from './registry.tsx';
import {
  AppearanceSection,
  ArrangeSection,
  DeckSection,
  EffectsSection,
  GeometrySection,
  SlideSection,
} from './sections.tsx';

/**
 * The right-hand panel.
 *
 * With a selection it shows the shared sections plus the selected type's own;
 * with none it shows the slide's properties, which is where transitions,
 * backgrounds and speaker notes live. Multi-selection displays the first
 * element's values and writes to all of them, which is the convention every
 * editor uses and the one people expect.
 */
export function Inspector() {
  const slide = useCurrentSlide();
  const selection = useUI((s) => s.selection);

  if (!slide) return <aside className="os-panel os-inspector" />;

  const ids = expandSelection(slide, selection);
  const elements = slide.elements.filter((el) => ids.includes(el.id));
  const primary = elements[0];

  return (
    <aside className="os-panel os-inspector">
      <header className="os-panel__header">
        <span>{primary ? typeLabel(elements) : 'Slide'}</span>
      </header>

      <div className="os-panel__body">
        {primary ? (
          <>
            <GeometrySection element={primary} />
            <TypeSection element={primary} />
            <AppearanceSection element={primary} />
            <EffectsSection element={primary} />
            <ArrangeSection />
            <FragmentPanel slide={slide} />
          </>
        ) : (
          <>
            <SlideSection slide={slide} />
            <FragmentPanel slide={slide} />
            {/* Below the slide's own properties, because that is the order the
                question is usually asked in: this slide first, the deck when
                the answer is "all of them". */}
            <DeckSection />
          </>
        )}
      </div>
    </aside>
  );
}

function TypeSection({ element }: { element: Element }) {
  const Specific = elementInspectors[element.type];
  return (
    <section className="os-section">
      <h3>{element.type}</h3>
      <Specific element={element as never} />
    </section>
  );
}

function typeLabel(elements: readonly Element[]): string {
  if (elements.length === 1) return elements[0]!.type;
  const types = new Set(elements.map((el) => el.type));
  return `${elements.length} selected${types.size === 1 ? ` · ${[...types][0]}` : ''}`;
}
