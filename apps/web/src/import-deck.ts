import type { DeckStore } from '@openslides/core';
import type { ImportFinding } from '@openslides/import';
import type { Deck, Element } from '@openslides/schema';
import { api } from './api.ts';

/**
 * What happens to an imported deck once the importer has finished with it.
 *
 * `@openslides/import` produces a `Deck` and knows nothing about accounts,
 * assets or the socket — it can be run from a unit test. This file is the other
 * half: the part that needs a server, and the reason it is here rather than in
 * the package.
 */

export interface UploadProgress {
  done: number;
  total: number;
}

const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

/**
 * Moves an imported deck's pictures into the deck's assets.
 *
 * The importer flattens a folder into one self-contained document, so every
 * picture arrives as a `data:` URI. Left that way the deck would work — the
 * schema takes any string — but every collaborator would receive several
 * megabytes of base64 in the document itself, forever, and a re-encode on the
 * server is exactly what the editor already does for a dropped image.
 *
 * A picture that will not upload keeps its `data:` URI rather than becoming a
 * hole in the slide. That is a worse deck, not a broken one, and it is said out
 * loud in the report.
 */
export async function uploadImportedPictures(
  deckId: string,
  deck: Deck,
  onProgress?: (progress: UploadProgress) => void,
): Promise<{ deck: Deck; findings: ImportFinding[] }> {
  const sources = new Set<string>();
  for (const slide of deck.slides) {
    for (const element of slide.elements) {
      if (element.type === 'image' && element.src.startsWith('data:')) sources.add(element.src);
    }
  }

  if (sources.size === 0) return { deck, findings: [] };

  const findings: ImportFinding[] = [];
  const uploaded = new Map<string, string>();
  let done = 0;
  onProgress?.({ done: 0, total: sources.size });

  // One at a time: the server re-encodes every one of them, and a folder of
  // fifty photographs sent at once is a denial of service against the machine
  // the person is also using to edit.
  for (const source of sources) {
    try {
      const asset = await api.uploadAsset(deckId, await asFile(source, done));
      uploaded.set(source, asset.url);
    } catch (cause) {
      findings.push({
        severity: 'lost',
        message: `A picture could not be stored (${message(cause)}), so it stays embedded in the deck.`,
      });
    }
    // Counted outside the call: `?.` skips its arguments too, so a progressless
    // caller would leave every picture named after the first one.
    done += 1;
    onProgress?.({ done, total: sources.size });
  }

  return { deck: rewriteSources(deck, uploaded), findings: collapse(findings) };
}

/** `data:` URIs are fetchable, and `fetch` is the only base64 decoder we need. */
async function asFile(source: string, index: number): Promise<File> {
  const blob = await fetch(source).then((response) => response.blob());
  const extension = IMAGE_EXTENSIONS[blob.type] ?? 'bin';
  return new File([blob], `picture-${index + 1}.${extension}`, { type: blob.type });
}

function rewriteSources(deck: Deck, uploaded: ReadonlyMap<string, string>): Deck {
  if (uploaded.size === 0) return deck;

  const rewrite = (element: Element): Element =>
    element.type === 'image' && uploaded.has(element.src)
      ? { ...element, src: uploaded.get(element.src)! }
      : element;

  return {
    ...deck,
    slides: deck.slides.map((slide) => ({ ...slide, elements: slide.elements.map(rewrite) })),
  };
}

/** Fifty identical failures are one fact, and the report is meant to be read. */
function collapse(findings: readonly ImportFinding[]): ImportFinding[] {
  const counts = new Map<string, number>();
  for (const finding of findings) counts.set(finding.message, (counts.get(finding.message) ?? 0) + 1);

  return [...counts].map(([message_, count]) => ({
    severity: 'lost' as const,
    message: count === 1 ? message_ : `${message_} (${count} pictures)`,
  }));
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/**
 * Waits until the document actually holds the imported deck.
 *
 * Seeding a *collaborative* document is not immediate: the store waits to hear
 * from the server first, because an empty document may be one the server has
 * not sent yet. So `whenReady` is not the signal — the deck appearing is. This
 * is what lets the import say "saved" and mean it.
 */
export async function whenSeeded(
  store: DeckStore & { whenReady: Promise<void> },
  timeoutMs = 10_000,
): Promise<boolean> {
  await store.whenReady;
  if (store.getSnapshot().slides.length > 0) return true;

  return new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      unsubscribe();
      resolve(false);
    }, timeoutMs);

    const unsubscribe = store.subscribe(() => {
      if (store.getSnapshot().slides.length === 0) return;
      clearTimeout(timer);
      unsubscribe();
      resolve(true);
    });
  });
}
