import * as Popover from '@radix-ui/react-popover';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HexColorInput, HexColorPicker } from 'react-colorful';

/**
 * Inspector form controls.
 *
 * Every field is uncontrolled while focused and re-syncs from the document when
 * it is not: typing "12" on the way to "120" must not commit a jump to 12, and a
 * collaborator's change must still land in the box the moment you stop editing.
 */

interface FieldProps {
  label: string;
  children: ReactNode;
}

export function Field({ label, children }: FieldProps) {
  return (
    <label className="os-field">
      <span className="os-field__label">{label}</span>
      {children}
    </label>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="os-field-row">{children}</div>;
}

interface NumberFieldProps {
  label: string;
  value: number | undefined;
  onChange(value: number): void;
  step?: number;
  min?: number;
  max?: number;
  suffix?: string;
}

export function NumberField({ label, value, onChange, step = 1, min, max, suffix }: NumberFieldProps) {
  const [draft, setDraft] = useState<string>(format(value));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(format(value));
  }, [value, editing]);

  const commit = (text: string): void => {
    const parsed = Number.parseFloat(text);
    if (Number.isFinite(parsed)) onChange(clamp(parsed, min, max));
    else setDraft(format(value));
  };

  return (
    <Field label={label}>
      <span className="os-input-wrap">
        <input
          type="number"
          className="os-input"
          value={draft}
          step={step}
          min={min}
          max={max}
          onFocus={() => setEditing(true)}
          onChange={(event) => {
            setDraft(event.target.value);
            commit(event.target.value);
          }}
          onBlur={(event) => {
            setEditing(false);
            commit(event.target.value);
          }}
        />
        {suffix && <span className="os-input__suffix">{suffix}</span>}
      </span>
    </Field>
  );
}

interface TextFieldProps {
  label: string;
  value: string | undefined;
  placeholder?: string;
  onChange(value: string): void;
}

export function TextField({ label, value, placeholder, onChange }: TextFieldProps) {
  const [draft, setDraft] = useState(value ?? '');
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(value ?? '');
  }, [value, editing]);

  return (
    <Field label={label}>
      <input
        type="text"
        className="os-input"
        value={draft}
        placeholder={placeholder}
        onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)}
        onChange={(event) => {
          setDraft(event.target.value);
          onChange(event.target.value);
        }}
      />
    </Field>
  );
}

interface SelectFieldProps<T extends string> {
  label: string;
  value: T | undefined;
  options: readonly { value: T; label: string }[];
  onChange(value: T): void;
  placeholder?: string;
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder,
}: SelectFieldProps<T>) {
  return (
    <Field label={label}>
      <select
        className="os-input"
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function ToggleField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean | undefined;
  onChange(value: boolean): void;
}) {
  return (
    <Field label={label}>
      <input
        type="checkbox"
        className="os-checkbox"
        checked={value ?? false}
        onChange={(event) => onChange(event.target.checked)}
      />
    </Field>
  );
}

export function ColorField({
  label,
  value,
  onChange,
  allowNone = true,
}: ColorProps) {
  return (
    <Field label={label}>
      <ColorSwatch label={label} value={value} onChange={onChange} allowNone={allowNone} />
    </Field>
  );
}

interface ColorProps {
  label: string;
  value: string | undefined;
  onChange(value: string | undefined): void;
  allowNone?: boolean;
}

/**
 * The swatch and its picker, without the inspector's label — the formatting bar
 * uses the same control, so it lives on its own rather than being reimplemented
 * two pixels differently. `transparent` is a real, useful value, so clearing the
 * colour gets a button rather than being spelled with an empty field.
 */
export function ColorSwatch({ label, value, onChange, allowNone = true }: ColorProps) {
  const swatch = value && value !== 'transparent' ? value : undefined;

  return (
      <span className="os-color">
        <Popover.Root>
          <Popover.Trigger asChild>
            <button
              type="button"
              className="os-color__swatch"
              style={swatch ? { background: swatch } : undefined}
              data-empty={swatch ? undefined : ''}
              aria-label={`${label} colour`}
            />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className="os-popover" sideOffset={6}>
              <HexColorPicker color={swatch ?? '#000000'} onChange={onChange} />
              <div className="os-color__row">
                <HexColorInput
                  className="os-input"
                  color={swatch ?? ''}
                  prefixed
                  onChange={onChange}
                />
                {allowNone && (
                  <button type="button" className="os-button" onClick={() => onChange(undefined)}>
                    None
                  </button>
                )}
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </span>
  );
}

function format(value: number | undefined): string {
  if (value === undefined) return '';
  return String(Math.round(value * 100) / 100);
}

function clamp(value: number, min?: number, max?: number): number {
  return Math.min(max ?? Infinity, Math.max(min ?? -Infinity, value));
}

interface ImageFieldProps {
  label: string;
  value: string;
  onChange(value: string): void;
  /** Absent when the host has nowhere to put a file; the URL box still works. */
  upload?: (file: File) => Promise<{ src: string }>;
}

/**
 * A picture, by URL or by choosing one.
 *
 * The URL box stays, because a deck imported from somewhere else arrives full
 * of them and being able to read and correct one matters. The button is what
 * makes the field usable by somebody who has a file rather than an address.
 */
export function ImageField({ label, value, onChange, upload }: ImageFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  return (
    <>
      <TextField label={label} value={value} placeholder="https://…" onChange={onChange} />
      {upload && (
        <>
          <button type="button" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? 'Uploading…' : 'Choose a picture…'}
          </button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            onChange={async (event) => {
              const file = event.target.files?.[0];
              // Cleared first, so choosing the same file twice fires again.
              event.target.value = '';
              if (!file) return;
              setBusy(true);
              try {
                onChange((await upload(file)).src);
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      )}
    </>
  );
}
