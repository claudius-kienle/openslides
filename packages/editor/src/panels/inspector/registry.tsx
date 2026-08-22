import { ELEMENT_TYPES, SHAPE_KINDS, type ElementOfType, type ElementType } from '@openslides/schema';
import { Upload } from 'lucide-react';
import type { FC } from 'react';
import { useImageInsertion } from '../../images.ts';
import { NumberField, Row, SelectField, TextField, ToggleField } from './fields.tsx';
import { usePatch } from './usePatch.ts';

/**
 * The per-type half of the inspector.
 *
 * A total `Record<ElementType, …>`, like the HTML renderer's registry and the
 * canvas's view registry. Adding an element type to the schema now fails to
 * compile in three places, all of them places that genuinely need a decision.
 */
export interface ElementInspectorProps<T extends ElementType = ElementType> {
  element: ElementOfType<T>;
}

export type ElementInspectorRegistry = { [T in ElementType]: FC<ElementInspectorProps<T>> };

const TextInspector: FC<ElementInspectorProps<'text'>> = ({ element }) => {
  const { patchStyle } = usePatch();
  const style = element.style;

  return (
    <>
      <Row>
        <NumberField
          label="Size"
          value={style.fontSize}
          min={4}
          onChange={(fontSize) => patchStyle({ fontSize }, 'style:fontSize')}
        />
        <SelectField
          label="Weight"
          value={style.fontWeight === undefined ? undefined : String(style.fontWeight)}
          options={[
            { value: '400', label: 'Regular' },
            { value: '500', label: 'Medium' },
            { value: '600', label: 'Semibold' },
            { value: '700', label: 'Bold' },
          ]}
          placeholder="Inherit"
          onChange={(value) => patchStyle({ fontWeight: value ? Number(value) : undefined })}
        />
      </Row>
      <TextField
        label="Font"
        value={style.fontFamily}
        placeholder="Deck default"
        onChange={(fontFamily) => patchStyle({ fontFamily: fontFamily || undefined }, 'style:fontFamily')}
      />
      <Row>
        <SelectField
          label="Align"
          value={style.align}
          options={[
            { value: 'left', label: 'Left' },
            { value: 'center', label: 'Centre' },
            { value: 'right', label: 'Right' },
            { value: 'justify', label: 'Justify' },
          ]}
          placeholder="Default"
          onChange={(align) => patchStyle({ align: align || undefined })}
        />
        <SelectField
          label="Vertical"
          value={style.valign}
          options={[
            { value: 'top', label: 'Top' },
            { value: 'middle', label: 'Middle' },
            { value: 'bottom', label: 'Bottom' },
          ]}
          placeholder="Top"
          onChange={(valign) => patchStyle({ valign: valign || undefined })}
        />
      </Row>
      <Row>
        <NumberField
          label="Line height"
          value={style.lineHeight}
          step={0.05}
          onChange={(lineHeight) => patchStyle({ lineHeight }, 'style:lineHeight')}
        />
        <NumberField
          label="Tracking"
          value={style.letterSpacing}
          step={0.1}
          onChange={(letterSpacing) => patchStyle({ letterSpacing }, 'style:letterSpacing')}
        />
      </Row>
    </>
  );
};

const ImageInspector: FC<ElementInspectorProps<'image'>> = ({ element }) => {
  const { patch } = usePatch();
  const images = useImageInsertion();

  return (
    <>
      <TextField label="Source" value={element.src} onChange={(src) => patch({ src }, 'image:src')} />
      {images.supported && (
        <div className="os-field">
          <span className="os-field__label" />
          {/* A URL is still a perfectly good source; this is the other way, for
              the picture that is on somebody's disk rather than on the web. */}
          <button type="button" className="os-input" onClick={() => images.replace(element.id)}>
            <Upload size={13} /> Upload a file
          </button>
        </div>
      )}
      <TextField
        label="Alt text"
        value={element.alt}
        placeholder="Describe the image"
        onChange={(alt) => patch({ alt }, 'image:alt')}
      />
      <SelectField
        label="Fit"
        value={element.fit}
        options={[
          { value: 'contain', label: 'Contain' },
          { value: 'cover', label: 'Cover' },
          { value: 'fill', label: 'Stretch' },
        ]}
        onChange={(fit) => patch({ fit })}
      />
    </>
  );
};

const ShapeInspector: FC<ElementInspectorProps<'shape'>> = ({ element }) => {
  const { patch } = usePatch();
  return (
    <SelectField
      label="Shape"
      value={element.shape}
      options={SHAPE_KINDS.map((value) => ({ value, label: capitalise(value) }))}
      onChange={(shape) => patch({ shape })}
    />
  );
};

const CodeInspector: FC<ElementInspectorProps<'code'>> = ({ element }) => {
  const { patch } = usePatch();
  return (
    <>
      <TextField
        label="Language"
        value={element.language}
        onChange={(language) => patch({ language }, 'code:language')}
      />
      <ToggleField
        label="Line numbers"
        value={element.lineNumbers}
        onChange={(lineNumbers) => patch({ lineNumbers })}
      />
    </>
  );
};

const IframeInspector: FC<ElementInspectorProps<'iframe'>> = ({ element }) => {
  const { patch } = usePatch();
  return (
    <>
      <TextField label="URL" value={element.src} onChange={(src) => patch({ src }, 'iframe:src')} />
      <TextField
        label="Allow"
        value={element.allow}
        placeholder="fullscreen; autoplay"
        onChange={(allow) => patch({ allow }, 'iframe:allow')}
      />
    </>
  );
};

const VideoInspector: FC<ElementInspectorProps<'video'>> = ({ element }) => {
  const { patch } = usePatch();
  return (
    <>
      <TextField label="Source" value={element.src} onChange={(src) => patch({ src }, 'video:src')} />
      <TextField
        label="Poster"
        value={element.poster}
        onChange={(poster) => patch({ poster }, 'video:poster')}
      />
      <Row>
        <ToggleField label="Controls" value={element.controls} onChange={(controls) => patch({ controls })} />
        <ToggleField label="Loop" value={element.loop} onChange={(loop) => patch({ loop })} />
      </Row>
      <Row>
        <ToggleField label="Autoplay" value={element.autoplay} onChange={(autoplay) => patch({ autoplay })} />
        <ToggleField label="Muted" value={element.muted} onChange={(muted) => patch({ muted })} />
      </Row>
    </>
  );
};

export const elementInspectors: ElementInspectorRegistry = {
  text: TextInspector,
  image: ImageInspector,
  shape: ShapeInspector,
  code: CodeInspector,
  iframe: IframeInspector,
  video: VideoInspector,
};

/** Labels for the insert menu, kept next to the registry they belong with. */
export const ELEMENT_LABELS: Record<ElementType, string> = {
  text: 'Text',
  image: 'Image',
  shape: 'Shape',
  code: 'Code',
  iframe: 'Embed',
  video: 'Video',
};

export const INSERTABLE_TYPES = ELEMENT_TYPES;

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
