import { createDeck, createElement, createSlide, type Deck } from '@openslides/schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from './api.ts';
import { uploadImportedPictures } from './import-deck.ts';

vi.mock('./api.ts', () => ({
  api: { uploadAsset: vi.fn() },
  ApiError: class ApiError extends Error {},
}));

const uploadAsset = vi.mocked(api.uploadAsset);

/** A 1×1 transparent GIF, small enough to write out. */
const RED = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
const BLUE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function deckWith(...sources: string[]): Deck {
  return createDeck({
    slides: sources.map((src) =>
      createSlide({ elements: [createElement('image', { x: 0, y: 0, w: 10, h: 10, src })] }),
    ),
  });
}

function sources(deck: Deck): string[] {
  return deck.slides.flatMap((slide) =>
    slide.elements.filter((el) => el.type === 'image').map((el) => el.src),
  );
}

describe('uploadImportedPictures', () => {
  beforeEach(() => {
    uploadAsset.mockReset();
    uploadAsset.mockImplementation((_deck, file) =>
      Promise.resolve({ id: 'a', url: `/api/assets/${file.name}`, width: 1, height: 1 }),
    );
  });

  it('moves every embedded picture into the deck and rewrites the source', async () => {
    const { deck, findings } = await uploadImportedPictures('deck1', deckWith(RED, BLUE));

    expect(sources(deck)).toEqual(['/api/assets/picture-1.gif', '/api/assets/picture-2.gif']);
    expect(findings).toEqual([]);
  });

  it('uploads one copy of a picture used on several slides', async () => {
    const { deck } = await uploadImportedPictures('deck1', deckWith(RED, RED, RED));

    expect(uploadAsset).toHaveBeenCalledTimes(1);
    expect(new Set(sources(deck)).size).toBe(1);
  });

  it('leaves a picture embedded when it will not upload, and says so once', async () => {
    uploadAsset.mockRejectedValue(new Error('that image is too large'));

    const { deck, findings } = await uploadImportedPictures('deck1', deckWith(RED, BLUE));

    // A worse deck, not a broken one: the slide still shows the picture.
    expect(sources(deck)).toEqual([RED, BLUE]);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('too large');
    expect(findings[0]?.message).toContain('2 pictures');
  });

  it('does not touch the server for a deck with no pictures', async () => {
    const deck = createDeck({ slides: [createSlide({ elements: [] })] });
    const result = await uploadImportedPictures('deck1', deck);

    expect(uploadAsset).not.toHaveBeenCalled();
    expect(result.deck).toBe(deck);
  });

  it('leaves a picture that already lives on the server alone', async () => {
    const { deck } = await uploadImportedPictures('deck1', deckWith('/api/assets/existing.png'));

    expect(uploadAsset).not.toHaveBeenCalled();
    expect(sources(deck)).toEqual(['/api/assets/existing.png']);
  });
});
