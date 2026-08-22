import { Code2, Image as ImageIcon, Square, Type } from 'lucide-react';
import { insertElement } from './commands.ts';
import { useCommandContext } from './context.tsx';
import { useImageInsertion } from './images.ts';

/**
 * What an empty slide says.
 *
 * A blank rectangle is a dead end for anyone who has not used this editor
 * before: nothing on it suggests that double-clicking does anything, or that
 * the toolbar above is where elements come from. Other editors solve this with
 * layout placeholders — "Click to add title" — which is the same idea, minus a
 * layout system this project does not have yet.
 *
 * It is drawn *inside* the stage but is not part of the slide: it disappears the
 * moment anything is added, never renders without chrome, and so cannot reach
 * the presentation or the parity screenshot. The card behind it is not styling
 * for its own sake — a slide can be any colour, white included.
 */
const OPTIONS = [
  { type: 'text', label: 'Text box', icon: Type },
  { type: 'image', label: 'Image', icon: ImageIcon },
  { type: 'shape', label: 'Shape', icon: Square },
  { type: 'code', label: 'Code', icon: Code2 },
] as const;

export function EmptySlideHint() {
  const context = useCommandContext();
  const images = useImageInsertion();

  return (
    <div className="os-empty-slide">
      <div className="os-empty-slide__card">
        <p className="os-empty-slide__title">This slide is empty</p>
        <p className="os-empty-slide__hint">Add something to it:</p>
        <div className="os-empty-slide__actions">
          {OPTIONS.map(({ type, label, icon: Icon }) => (
            <button
              key={type}
              type="button"
              onClick={() =>
                type === 'image' && images.supported ? images.pick() : insertElement(context, type)
              }
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
