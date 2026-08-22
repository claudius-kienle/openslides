import type { PresentationHandle } from '@openslides/core';
import { DeckEditor } from '@openslides/editor';
import { revealEngine } from '@openslides/present';
import { useEffect, useRef, useState } from 'react';
import { useHashParams } from '../hash.ts';
import { useFixtureStore } from '../use-store.ts';

/**
 * The parity check.
 *
 * The editor canvas and the reveal.js presentation are stacked in one box at the
 * same size, so both scale the 1280×720 logical canvas by the same factor.
 * "Difference" blending paints identical pixels black: any edge that lights up is
 * a coordinate or styling drift between the two renderers, which is precisely
 * the class of bug everything downstream would inherit.
 */
export function ParityRoute() {
  const params = useHashParams();
  // `#/parity?bare&layer=editor` renders one layer full-bleed at scale 1, which
  // is what the screenshot test compares. Same components, no second code path.
  const bare = params.has('bare');
  const layer = params.get('layer') ?? 'both';
  const showEditor = layer !== 'reveal';
  const showReveal = layer !== 'editor';

  const { store, ready } = useFixtureStore();
  const containerRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<PresentationHandle | null>(null);

  const [slideIndex, setSlideIndex] = useState(Number(params.get('slide') ?? 0));
  const [opacity, setOpacity] = useState(0.5);
  const [difference, setDifference] = useState(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!ready || !store || !container || !showReveal) return;

    let cancelled = false;
    revealEngine
      .mount(container, store.getSnapshot(), {
        embedded: true,
        controls: false,
        keyboard: false,
        transitionsDisabled: true,
      })
      .then((handle) => {
        if (cancelled) {
          handle.destroy();
          return;
        }
        handleRef.current = handle;
        handle.goTo(slideIndex);
      });

    return () => {
      cancelled = true;
      handleRef.current?.destroy();
      handleRef.current = null;
    };
    // Mount once per store; slide changes are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, store, showReveal]);

  useEffect(() => {
    handleRef.current?.goTo(slideIndex);
  }, [slideIndex]);

  if (!ready || !store) return <div className="grid h-full place-items-center text-slate-500">Loading…</div>;

  const deck = store.getSnapshot();
  const slide = deck.slides[slideIndex];

  return (
    <div className="flex h-full flex-col">
      {!bare && (
      <div className="flex flex-none flex-wrap items-center gap-6 border-b border-[#1e2430] px-4 py-2 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <span>slide</span>
          {deck.slides.map((_, index) => (
            <button
              key={index}
              type="button"
              onClick={() => setSlideIndex(index)}
              className={`rounded border px-2 py-0.5 ${
                index === slideIndex ? 'border-sky-500 text-sky-400' : 'border-[#2a3446]'
              }`}
            >
              {index + 1}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2">
          <span>reveal layer</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={opacity}
            onChange={(event) => setOpacity(Number(event.target.value))}
          />
          <span className="w-10 tabular-nums">{Math.round(opacity * 100)}%</span>
        </label>

        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={difference}
            onChange={(event) => setDifference(event.target.checked)}
          />
          <span>difference blend — identical pixels go black</span>
        </label>
      </div>
      )}

      <div className="relative min-h-0 flex-1">
        {showEditor && (
        <div className="absolute inset-0">
          {slide && (
            <DeckEditor
              key={slide.id}
              store={store}
              initialSlideId={slide.id}
              toolbar={<></>}
              canvas={{ chrome: false, padding: 0 }}
            />
          )}
        </div>
        )}
        {showReveal && (
        <div
          ref={containerRef}
          className="pointer-events-none absolute inset-0"
          style={{
            opacity: bare ? 1 : opacity,
            mixBlendMode: bare || !difference ? 'normal' : 'difference',
          }}
        />
        )}
      </div>
    </div>
  );
}
