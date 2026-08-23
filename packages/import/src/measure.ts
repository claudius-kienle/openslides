import type { Measurement } from './measurement.ts';
import { PROBE_SOURCE } from './probe-source.ts';

/**
 * Renders a deck and reads what the browser computed.
 *
 * This is the load-bearing idea of the whole importer: a reveal deck keeps its
 * geometry in CSS, not in markup — titles and bodies are placed by rules like
 * `section > h2 { position:absolute; left: calc(var(--title-x) + …) }` — so a
 * markup parser learns nothing about where anything is. A browser knows,
 * because a browser just laid it out.
 *
 * **The frame is not same-origin, and that is not negotiable.** It executes
 * whatever JavaScript the deck ships. `apps/collab/src/assets.ts` already
 * refuses SVG uploads for a strictly smaller version of this risk — "it is a
 * document that can run script, and it would run it on this application's own
 * origin, next to the session cookie" — and running a whole HTML document there
 * would be worse. So: `sandbox="allow-scripts"` with no `allow-same-origin`,
 * which puts the deck on an opaque origin where it cannot reach the session
 * cookie, IndexedDB, or this document.
 *
 * The consequence is that we cannot read `contentDocument` either, so the
 * measuring happens *inside* the frame and comes back over `postMessage`.
 */

export interface MeasureOptions {
  /** Logical canvas. reveal is configured with exactly these numbers. */
  width: number;
  height: number;
  /** How long to wait for the frame to report, in ms. */
  timeoutMs?: number;
}

export class MeasureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MeasureError';
  }
}

const DEFAULT_TIMEOUT = 30_000;

export async function measureDeck(html: string, options: MeasureOptions): Promise<Measurement> {
  const { width, height, timeoutMs = DEFAULT_TIMEOUT } = options;

  const probe = PROBE_SOURCE.replace('__WIDTH__', String(width)).replace('__HEIGHT__', String(height));
  const document_ = withProbe(html, probe);

  const frame = document.createElement('iframe');
  // No `allow-same-origin`: the deck runs on an opaque origin. Everything else
  // in this file is a consequence of that one attribute.
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('scrolling', 'no');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = [
    'position:fixed',
    'left:-10000px',
    'top:0',
    `width:${width}px`,
    `height:${height}px`,
    'border:0',
    'visibility:hidden',
    'pointer-events:none',
  ].join(';');

  return new Promise<Measurement>((resolve, reject) => {
    let settled = false;

    const finish = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
      frame.remove();
      fn();
    };

    const onMessage = (event: MessageEvent): void => {
      // The frame is the only thing we accept from. `event.origin` is the
      // string "null" for an opaque origin, so identity is the check that
      // means anything here.
      if (event.source !== frame.contentWindow) return;

      const data = event.data as { type?: string; measurement?: Measurement; message?: string };
      if (data?.type === 'openslides-measured' && data.measurement) {
        const measurement = data.measurement;
        finish(() => resolve(measurement));
      } else if (data?.type === 'openslides-measure-failed') {
        finish(() => reject(new MeasureError(data.message ?? 'The deck failed to render.')));
      }
    };

    const timer = setTimeout(() => {
      finish(() =>
        reject(
          new MeasureError(
            `The deck did not finish rendering within ${Math.round(timeoutMs / 1000)}s. ` +
              'It may be waiting on something that is not in the bundle.',
          ),
        ),
      );
    }, timeoutMs);

    window.addEventListener('message', onMessage);
    frame.srcdoc = document_;
    document.body.appendChild(frame);
  });
}

/**
 * The probe goes last, after everything the deck ships, because it has to
 * observe the result of those scripts rather than race them.
 */
function withProbe(html: string, probe: string): string {
  const script = `<script>${probe}</script>`;
  const close = html.lastIndexOf('</body>');
  return close === -1 ? html + script : html.slice(0, close) + script + html.slice(close);
}
