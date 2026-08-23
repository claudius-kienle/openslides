import { findEntryCandidates, fromInput, type Bundle } from './bundle.ts';
import { classify } from './classify.ts';
import { inlineBundle } from './inline.ts';
import { measureDeck } from './measure.ts';
import type { ImportFinding } from './report.ts';
import type { Deck } from '@openslides/schema';

/**
 * The whole pipeline: a folder or a zip in, a deck out.
 *
 * The steps are exported individually too, because the entry document is a
 * question only the person importing can answer — a repository often holds
 * several plausible HTML files, and guessing wastes their time in a way that is
 * not obvious to them.
 */

export interface ImportOptions {
  /** Which HTML in the bundle is the deck. Defaults to the best candidate. */
  entry?: string;
  title?: string;
  width?: number;
  height?: number;
  /** Called for each `<img>` src, to move the picture into the deck's assets. */
  resolveImage?: (src: string) => string;
  onProgress?: (stage: ImportStage) => void;
}

export type ImportStage = 'reading' | 'inlining' | 'measuring' | 'converting';

export interface ImportResult {
  deck: Deck;
  findings: ImportFinding[];
  entry: string;
}

export async function importRevealBundle(
  input: readonly File[] | Bundle,
  options: ImportOptions = {},
): Promise<ImportResult> {
  const report = options.onProgress ?? (() => {});

  report('reading');
  const bundle = Array.isArray(input) ? await fromInput(input) : (input as Bundle);

  const entry = options.entry ?? findEntryCandidates(bundle)[0]?.path;
  if (!entry) throw new Error('No reveal.js presentation was found in that folder.');

  report('inlining');
  const { html, missing } = inlineBundle(bundle, entry);

  report('measuring');
  const measurement = await measureDeck(html, {
    width: options.width ?? 1280,
    height: options.height ?? 720,
  });

  report('converting');
  const { deck, report: findings } = classify(measurement, {
    title: options.title,
    resolveImage: options.resolveImage,
  });

  for (const path of missing) {
    findings.add('lost', `Referenced but not in the folder: ${path}`);
  }

  return { deck, findings: findings.summarise(), entry };
}
