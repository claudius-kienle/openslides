import * as Popover from '@radix-ui/react-popover';
import { useEffect, useState, type ReactNode } from 'react';
import { HexColorInput, HexColorPicker } from 'react-colorful';

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="os-field"><span className="os-field-label">{label}</span>{children}</label>;
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="os-field-row">{children}</div>;
}

export function NumberField({ label, value, onChange, min, max, step = 1, suffix, disabled }: {
  label: string; value: number; onChange(value: number): void; min?: number; max?: number; step?: number; suffix?: string; disabled?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setDraft(String(Math.round(value * 100) / 100)); }, [focused, value]);
  const commit = (text: string) => {
    const parsed = Number.parseFloat(text);
    if (Number.isFinite(parsed)) onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, parsed)));
  };
  return <Field label={label}><span className="os-input-wrap"><input className="os-input" type="number" value={draft} min={min} max={max} step={step} disabled={disabled}
    onFocus={() => setFocused(true)} onChange={(event) => { setDraft(event.target.value); commit(event.target.value); }}
    onBlur={(event) => { setFocused(false); commit(event.target.value); }} />{suffix && <span>{suffix}</span>}</span></Field>;
}

export function SelectField({ label, value, options, onChange, disabled }: {
  label: string; value: string; options: readonly { value: string; label: string }[]; onChange(value: string): void; disabled?: boolean;
}) {
  return <Field label={label}><select className="os-input" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
    {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select></Field>;
}

export function ToggleField({ label, value, onChange, disabled }: { label: string; value: boolean; onChange(value: boolean): void; disabled?: boolean }) {
  return <Field label={label}><button type="button" role="switch" aria-checked={value} className="os-switch" data-on={value ? '' : undefined} disabled={disabled}
    onClick={() => onChange(!value)}><span /></button></Field>;
}

export function ColorField({ label, value, fallback = '#ffffff', onChange, disabled }: {
  label: string; value: string; fallback?: string; onChange(value: string): void; disabled?: boolean;
}) {
  return <Field label={label}><ColorSwatch label={label} value={value} fallback={fallback} onChange={onChange} disabled={disabled} /></Field>;
}

export function ColorSwatch({ label, value, fallback = '#ffffff', onChange, disabled }: {
  label: string; value: string; fallback?: string; onChange(value: string): void; disabled?: boolean;
}) {
  const color = /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim() : fallback;
  return <Popover.Root><Popover.Trigger asChild><button type="button" className="os-color-swatch" disabled={disabled} aria-label={label} style={{ background: color }} /></Popover.Trigger>
    <Popover.Portal><Popover.Content className="os-color-popover" sideOffset={8} collisionPadding={12}>
      <HexColorPicker color={color} onChange={onChange} />
      <HexColorInput className="os-input" color={color} prefixed onChange={onChange} />
      <Popover.Arrow className="os-popover-arrow" />
    </Popover.Content></Popover.Portal></Popover.Root>;
}
