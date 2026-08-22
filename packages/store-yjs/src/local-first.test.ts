import { createDeck, createSlide } from '@openslides/schema';
import { describe, expect, it } from 'vitest';
import { createYjsDeckStore } from './yjs-store.ts';

/**
 * The promise this round must not quietly break.
 *
 * A collaboration server that is down, unreachable, or simply not running on a
 * developer's laptop has to be a non-event: the editor opens, the deck is there,
 * and edits are accepted. If `whenReady` ever starts waiting on the socket, the
 * symptom is a blank editor whenever the network is unhappy — and "local-first"
 * stops being true without anything failing loudly enough to notice.
 */

/** Nothing listens here. Connecting fails, and that is the point. */
const DEAD_SERVER = 'ws://127.0.0.1:9';

const fixture = () => createDeck({ slides: [createSlide({ id: 's1' })] });

describe('with the collaboration server down', () => {
  it('resolves whenReady without the network', async () => {
    const store = createYjsDeckStore({
      initial: fixture(),
      collab: { url: DEAD_SERVER, room: 'nobody-is-listening' },
    });

    // No fake timers and no polling: this must already be settled.
    await expect(
      Promise.race([store.whenReady, new Promise((_, reject) => setTimeout(reject, 500))]),
    ).resolves.toBeUndefined();

    expect(store.presence?.status()).not.toBe('connected');
    store.destroy();
  });

  it('still seeds and accepts edits once it gives up waiting', async () => {
    const store = createYjsDeckStore({
      initial: fixture(),
      collab: { url: DEAD_SERVER, room: 'nobody-is-listening' },
    });
    await store.whenReady;

    // Seeding waits for the server to speak before deciding the document is
    // genuinely new — but only for as long as its grace period.
    await expect.poll(() => store.getSnapshot().slides.length, { timeout: 6_000 }).toBe(1);

    store.apply([{ kind: 'slide.insert', index: 1, slide: createSlide({ id: 's2' }) }]);
    expect(store.getSnapshot().slides.map((slide) => slide.id)).toEqual(['s1', 's2']);

    store.destroy();
  }, 10_000);
});
