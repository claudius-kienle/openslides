import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { it } from 'vitest';
import { inlineBundle } from './inline.ts';

/**
 * Not a test — a recorder, kept here because it needs the package's own modules
 * and vitest is what compiles them.
 *
 * It flattens a deck folder into the single document the measuring frame is
 * given, which is the thing to look at when an import goes wrong: nearly every
 * failure is either a reference that did not resolve or a script that did not
 * survive inlining, and both are visible in the output.
 *
 *   RECORD_ROOT=../promi-reveal RECORD_OUT=/tmp/deck.html \
 *     pnpm vitest run packages/import/src/record-fixture.test.ts
 *
 * Skipped unless `RECORD_ROOT` is set, so an ordinary test run never sees it.
 */
const ROOT = process.env.RECORD_ROOT;
const ENTRY = process.env.RECORD_ENTRY ?? 'index.html';
const OUT = process.env.RECORD_OUT ?? '/tmp/openslides-import-record.html';

it.skipIf(!ROOT)('records the document handed to the measuring frame', () => {
  const files = new Map<string, Uint8Array>();

  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else files.set(relative(ROOT as string, full), new Uint8Array(readFileSync(full)));
    }
  };
  walk(ROOT as string);

  const result = inlineBundle({ files, label: ROOT as string }, ENTRY);
  writeFileSync(OUT, result.html);

  console.log(
    `${files.size} files -> ${(result.html.length / 1024 / 1024).toFixed(1)} MB at ${OUT}` +
      (result.missing.length ? `\nmissing: ${result.missing.join(', ')}` : ''),
  );
});
