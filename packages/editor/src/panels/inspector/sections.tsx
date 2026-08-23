import type { SlidePatch } from '@openslides/core';
import { FRAGMENT_EFFECTS, TRANSITIONS, type Element, type Slide } from '@openslides/schema';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  Lock,
  MoveDown,
  MoveUp,
  Unlock,
} from 'lucide-react';
import { getCommand, isAvailable, runCommand, type CommandContext, type CommandId } from '../../commands.ts';
import { useCommandContext, useDeck, useEditor } from '../../context.tsx';
import type { ReactNode } from 'react';
import { ColorField, NumberField, Row, SelectField, TextField, ToggleField } from './fields.tsx';
import { usePatch } from './usePatch.ts';

/** Sections shared by every element type. */

export function GeometrySection({ element }: { element: Element }) {
  const { patch } = usePatch();
  return (
    <section className="os-section">
      <h3>Position</h3>
      <Row>
        <NumberField label="X" value={element.x} onChange={(x) => patch({ x }, 'geo:x')} />
        <NumberField label="Y" value={element.y} onChange={(y) => patch({ y }, 'geo:y')} />
      </Row>
      <Row>
        <NumberField label="W" value={element.w} min={1} onChange={(w) => patch({ w }, 'geo:w')} />
        <NumberField label="H" value={element.h} min={1} onChange={(h) => patch({ h }, 'geo:h')} />
      </Row>
      <Row>
        <NumberField
          label="Rotation"
          value={element.rotation}
          suffix="°"
          onChange={(rotation) => patch({ rotation }, 'geo:rotation')}
        />
        <NumberField
          label="Opacity"
          value={element.opacity}
          min={0}
          max={1}
          step={0.05}
          onChange={(opacity) => patch({ opacity }, 'geo:opacity')}
        />
      </Row>
    </section>
  );
}

export function AppearanceSection({ element }: { element: Element }) {
  const { patch, patchStyle } = usePatch();
  const style = element.style;

  return (
    <section className="os-section">
      <h3>Appearance</h3>
      <ColorField label="Fill" value={style.fill} onChange={(fill) => patchStyle({ fill })} />
      <ColorField label="Text" value={style.color} onChange={(color) => patchStyle({ color })} />
      <Row>
        <ColorField label="Stroke" value={style.stroke} onChange={(stroke) => patchStyle({ stroke })} />
        <NumberField
          label="Width"
          value={style.strokeWidth}
          min={0}
          onChange={(strokeWidth) => patchStyle({ strokeWidth }, 'style:strokeWidth')}
        />
      </Row>
      <Row>
        <NumberField
          label="Radius"
          value={style.radius}
          min={0}
          onChange={(radius) => patchStyle({ radius }, 'style:radius')}
        />
        <NumberField
          label="Padding"
          value={style.padding}
          min={0}
          onChange={(padding) => patchStyle({ padding }, 'style:padding')}
        />
      </Row>
      <ToggleField label="Locked" value={element.locked} onChange={(locked) => patch({ locked })} />
    </section>
  );
}

const ALIGN_BUTTONS: { id: CommandId; title: string; Icon: typeof AlignStartVertical }[] = [
  { id: 'alignLeft', title: 'Align left', Icon: AlignStartVertical },
  { id: 'alignCenter', title: 'Align centre', Icon: AlignCenterVertical },
  { id: 'alignRight', title: 'Align right', Icon: AlignEndVertical },
  { id: 'alignTop', title: 'Align top', Icon: AlignStartHorizontal },
  { id: 'alignMiddle', title: 'Align middle', Icon: AlignCenterHorizontal },
  { id: 'alignBottom', title: 'Align bottom', Icon: AlignEndHorizontal },
];

export function ArrangeSection() {
  const context = useCommandContext();

  return (
    <section className="os-section">
      <h3>Arrange</h3>
      <div className="os-iconbar">
        {ALIGN_BUTTONS.map(({ id, title, Icon }) => (
          <CommandButton key={id} id={id} title={title}>
            <Icon size={14} />
          </CommandButton>
        ))}
      </div>
      <div className="os-iconbar">
        <CommandButton id="distributeHorizontally" title="Distribute horizontally">
          ⇔
        </CommandButton>
        <CommandButton id="distributeVertically" title="Distribute vertically">
          ⇕
        </CommandButton>
        <CommandButton id="bringToFront" title="Bring to front">
          <MoveUp size={14} />
        </CommandButton>
        <CommandButton id="sendToBack" title="Send to back">
          <MoveDown size={14} />
        </CommandButton>
        <CommandButton id="lock" title="Lock">
          <Lock size={14} />
        </CommandButton>
        <CommandButton id="unlock" title="Unlock">
          <Unlock size={14} />
        </CommandButton>
      </div>
      <div className="os-iconbar">
        <CommandButton id="group" title="Group">
          Group
        </CommandButton>
        <CommandButton id="ungroup" title="Ungroup">
          Ungroup
        </CommandButton>
      </div>
      <p className="os-hint">{context.selection.length} selected</p>
    </section>
  );
}

/**
 * Effects the presentation engine understands: reveal's fragments and
 * auto-animate. Both are plain document fields; the engine reads them from the
 * markup the renderer emits.
 */
export function EffectsSection({ element }: { element: Element }) {
  const { patch } = usePatch();
  const deck = useDeck();
  const context = useCommandContext();

  const slideIndex = deck.slides.findIndex((slide) => slide.id === context.slide?.id);
  const previous = deck.slides[slideIndex - 1];

  return (
    <section className="os-section">
      <h3>Effects</h3>

      <SelectField
        label="Fragment"
        value={element.fragment?.effect}
        placeholder="None"
        options={FRAGMENT_EFFECTS.map((value) => ({ value, label: value.replace(/-/g, ' ') }))}
        onChange={(effect) => {
          if (!effect) runCommand('removeFragment', context);
          else if (!element.fragment) runCommand('addFragment', context);
          else patch({ fragment: { ...element.fragment, effect } });
        }}
      />
      {element.fragment && (
        <NumberField
          label="Step"
          value={element.fragment.index + 1}
          min={1}
          onChange={(step) => patch({ fragment: { ...element.fragment!, index: Math.max(0, step - 1) } })}
        />
      )}

      <AutoAnimateField element={element} previous={previous} />
    </section>
  );
}

/**
 * Auto-animate pairs an element with one on the previous slide by giving both
 * the same id; reveal then morphs one into the other. Offering the previous
 * slide's elements by name is the difference between a feature and a field.
 */
function AutoAnimateField({ element, previous }: { element: Element; previous: Slide | undefined }) {
  const { patch } = usePatch();
  const { store } = useEditor();

  const candidates = previous?.elements ?? [];

  return (
    <>
      <SelectField
        label="Animate from"
        value={element.autoAnimateId}
        placeholder="Nothing"
        options={candidates.map((candidate) => ({
          value: candidate.autoAnimateId ?? candidate.id,
          label: `${candidate.type} · ${candidate.id.slice(-4)}`,
        }))}
        onChange={(autoAnimateId) => {
          if (!autoAnimateId || !previous) {
            patch({ autoAnimateId: undefined });
            return;
          }
          // The pairing has to exist on both sides, so stamp the source too if
          // it does not already carry an id.
          const source = candidates.find((c) => (c.autoAnimateId ?? c.id) === autoAnimateId);
          if (source && !source.autoAnimateId) {
            store.apply([
              {
                kind: 'element.patch',
                slideId: previous.id,
                elementId: source.id,
                patch: { autoAnimateId },
              },
            ]);
          }
          patch({ autoAnimateId });
        }}
      />
      {element.autoAnimateId && !previous && (
        <p className="os-hint">Auto-animate needs a preceding slide to morph from.</p>
      )}
    </>
  );
}

/** Shown when nothing is selected: the slide's own properties. */
export function SlideSection({ slide }: { slide: Slide }) {
  const { store } = useEditor();
  const deck = useDeck();

  const patch = (value: SlidePatch): void => {
    store.apply([{ kind: 'slide.patch', slideId: slide.id, patch: value }], {
      // Typing notes should not leave one undo step per keystroke.
      coalesceKey: `slide:${slide.id}`,
    });
  };

  return (
    <>
      <section className="os-section">
        <h3>Slide</h3>
        <SelectField
          label="Transition"
          value={slide.transition}
          placeholder={`Deck default (${deck.meta.transition})`}
          options={TRANSITIONS.map((value) => ({ value, label: value }))}
          onChange={(transition) => patch({ transition: transition || undefined })}
        />
        <ToggleField
          label="Auto-animate"
          value={slide.autoAnimate}
          onChange={(autoAnimate) => patch({ autoAnimate })}
        />
      </section>

      <section className="os-section">
        <h3>Background</h3>
        <SelectField
          label="Type"
          value={slide.background?.type}
          placeholder="None"
          options={[
            { value: 'color', label: 'Colour' },
            { value: 'gradient', label: 'Gradient' },
            { value: 'image', label: 'Image' },
            // Offered only where one already exists: a stack of layers comes
            // from an imported theme, and there is nothing to build one from
            // here. Picking anything else replaces it, which is a real choice.
            ...(slide.background?.type === 'layers'
              ? [{ value: 'layers', label: 'Master artwork' }]
              : []),
          ]}
          onChange={(type) => {
            if (!type) return patch({ background: undefined });
            if (type === 'layers') return;
            if (type === 'color') return patch({ background: { type: 'color', color: '#111827' } });
            if (type === 'gradient')
              return patch({
                background: { type: 'gradient', gradient: 'linear-gradient(135deg,#1e1b4b,#0f172a)' },
              });
            return patch({ background: { type: 'image', src: '', size: 'cover' } });
          }}
        />
        {slide.background?.type === 'color' && (
          <ColorField
            label="Colour"
            value={slide.background.color}
            allowNone={false}
            onChange={(color) => color && patch({ background: { type: 'color', color } })}
          />
        )}
        {slide.background?.type === 'gradient' && (
          <TextField
            label="CSS"
            value={slide.background.gradient}
            onChange={(gradient) => patch({ background: { type: 'gradient', gradient } })}
          />
        )}
        {slide.background?.type === 'image' && (
          <TextField
            label="URL"
            value={slide.background.src}
            onChange={(src) => patch({ background: { type: 'image', src, size: 'cover' } })}
          />
        )}
        {slide.background?.type === 'layers' && (
          <p className="os-hint">
            {slide.background.layers.length} layers from the deck this was imported from. Changing the
            type above replaces them.
          </p>
        )}
      </section>

      <section className="os-section">
        <h3>Speaker notes</h3>
        <textarea
          className="os-textarea"
          value={slide.notes}
          rows={5}
          placeholder="Only you will see these."
          onChange={(event) => patch({ notes: event.target.value })}
        />
      </section>
    </>
  );
}

function CommandButton({ id, title, children }: { id: CommandId; title: string; children: ReactNode }) {
  const context: CommandContext = useCommandContext();
  return (
    <button
      type="button"
      title={title}
      className="os-iconbutton"
      disabled={!isAvailable(getCommand(id), context)}
      onClick={() => runCommand(id, context)}
    >
      {children}
    </button>
  );
}
