import { selectionBounds } from '@openslides/core';
import { useCurrentSlide } from '../context.tsx';
import { usePeers } from './usePresence.ts';

/**
 * Peers' selections, drawn in the logical coordinate space of the stage.
 *
 * These are outlines computed from the *document* — the elements a peer has
 * selected — using the same `selectionBounds` the transform layer uses, so a
 * remote selection sits exactly where the local one would. Nothing here is
 * interactive: it is a picture of somebody else's intent, and clicking it must
 * hit whatever is underneath.
 */
export interface RemoteSelectionsProps {
  /** Logical-to-screen factor; the layer is drawn inside the scaled stage. */
  scale: number;
}

export function RemoteSelections({ scale }: RemoteSelectionsProps) {
  const slide = useCurrentSlide();
  const peers = usePeers();
  if (!slide) return null;

  return (
    <div className="os-remote-selections">
      {peers.map((peer) => {
        // A peer looking at another slide is not drawn on this one.
        if (peer.slideId !== slide.id || peer.selection.length === 0) return null;
        const elements = slide.elements.filter((el) => peer.selection.includes(el.id));
        if (elements.length === 0) return null;

        const bounds = selectionBounds(elements);
        return (
          <div
            key={peer.clientId}
            className="os-remote-selection"
            style={{
              left: bounds.x * scale,
              top: bounds.y * scale,
              width: bounds.w * scale,
              height: bounds.h * scale,
              borderColor: peer.user.colour,
            }}
          >
            <span className="os-remote-selection__label" style={{ background: peer.user.colour }}>
              {peer.user.name}
            </span>
          </div>
        );
      })}
    </div>
  );
}
