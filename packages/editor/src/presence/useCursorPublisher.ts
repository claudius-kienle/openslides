import { useEffect } from 'react';
import { usePresencePort } from './usePresence.ts';

/**
 * Publishes the local pointer, in the stage's logical coordinates.
 *
 * Screen positions would be meaningless to a peer whose window is a different
 * size or whose zoom is different, so the pointer is divided by the scale before
 * it is sent and multiplied by the receiver's scale when drawn — the same trick
 * that makes the whole editor resolution-independent.
 *
 * Sending is capped at one frame: a pointer produces events far faster than
 * anybody can perceive, and awareness updates are broadcast to every peer.
 */
export function usePublishCursor(frame: HTMLElement | null, scale: number): void {
  const presence = usePresencePort();

  useEffect(() => {
    if (!presence || !frame || scale <= 0) return;

    let pending: { x: number; y: number } | null = null;
    let raf = 0;

    const flush = (): void => {
      raf = 0;
      if (pending) presence.setLocalPresence({ cursor: pending });
      pending = null;
    };

    const onPointerMove = (event: PointerEvent): void => {
      const rect = frame.getBoundingClientRect();
      pending = { x: (event.clientX - rect.left) / scale, y: (event.clientY - rect.top) / scale };
      raf ||= requestAnimationFrame(flush);
    };

    // A cursor that stays where the pointer left the canvas is a ghost; peers
    // should see it disappear.
    const onPointerLeave = (): void => {
      pending = null;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      presence.setLocalPresence({ cursor: null });
    };

    frame.addEventListener('pointermove', onPointerMove);
    frame.addEventListener('pointerleave', onPointerLeave);
    return () => {
      frame.removeEventListener('pointermove', onPointerMove);
      frame.removeEventListener('pointerleave', onPointerLeave);
      if (raf) cancelAnimationFrame(raf);
      presence.setLocalPresence({ cursor: null });
    };
  }, [presence, frame, scale]);
}
