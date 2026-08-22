import { PerfectCursor } from 'perfect-cursors';
import { memo, useEffect, useRef } from 'react';
import { useCurrentSlide } from '../context.tsx';
import { usePeers } from './usePresence.ts';

/**
 * Peers' pointers.
 *
 * Awareness updates arrive at whatever rate the network manages — bursts, gaps,
 * a stall on a bad connection — and a cursor moved directly to each reported
 * position looks broken rather than remote. `perfect-cursors` fits a spline
 * through the points and animates along it, which is the difference between "a
 * person is moving their mouse" and "a div is teleporting".
 *
 * Positions are written straight to the DOM node rather than through state: this
 * runs at animation cadence for every peer, and re-rendering React sixty times a
 * second per collaborator is how a canvas starts to stutter.
 */
export interface RemoteCursorsProps {
  /** Logical-to-screen factor; cursors are positioned in stage coordinates. */
  scale: number;
}

export function RemoteCursors({ scale }: RemoteCursorsProps) {
  const slide = useCurrentSlide();
  const peers = usePeers();
  if (!slide) return null;

  return (
    <div className="os-remote-cursors">
      {peers.map((peer) =>
        peer.slideId === slide.id && peer.cursor ? (
          <RemoteCursor
            key={peer.clientId}
            colour={peer.user.colour}
            name={peer.user.name}
            x={peer.cursor.x * scale}
            y={peer.cursor.y * scale}
          />
        ) : null,
      )}
    </div>
  );
}

interface RemoteCursorProps {
  colour: string;
  name: string;
  x: number;
  y: number;
}

const RemoteCursor = memo(function RemoteCursor({ colour, name, x, y }: RemoteCursorProps) {
  const node = useRef<HTMLDivElement | null>(null);
  const cursor = useRef<PerfectCursor | null>(null);

  useEffect(() => {
    const pc = new PerfectCursor((point: number[]) => {
      const element = node.current;
      if (element) element.style.transform = `translate(${point[0] ?? 0}px, ${point[1] ?? 0}px)`;
    });
    cursor.current = pc;
    return () => {
      pc.dispose();
      cursor.current = null;
    };
  }, []);

  useEffect(() => {
    cursor.current?.addPoint([x, y]);
  }, [x, y]);

  return (
    <div ref={node} className="os-remote-cursor">
      <svg width="14" height="18" viewBox="0 0 14 18" fill="none" aria-hidden>
        <path d="M1 1 L1 14 L4.5 10.8 L7 16.5 L9.5 15.3 L7 9.8 L11.5 9.5 Z" fill={colour} stroke="white" strokeWidth="1" />
      </svg>
      <span className="os-remote-cursor__label" style={{ background: colour }}>
        {name}
      </span>
    </div>
  );
});
