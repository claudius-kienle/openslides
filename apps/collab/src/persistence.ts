import { Database } from '@hocuspocus/extension-database';
import { snapshotDocument } from '@openslides/document';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import * as Y from 'yjs';
import { deckIdFrom, touchDeck } from './decks.ts';

export interface PersistenceOptions { db: DatabaseSync; directory: string; }

export function createPersistence({ db, directory }: PersistenceOptions): Database {
  const root = resolve(directory);
  const deckDirectory = (name: string) => join(root, deckIdFrom(name) ?? encodeURIComponent(name));
  return new Database({
    async fetch({ documentName }) {
      try { return new Uint8Array(await readFile(join(deckDirectory(documentName), 'document.yjs'))); }
      catch (cause) {
        if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw cause;
      }
    },
    async store({ documentName, document }) {
      const target = deckDirectory(documentName);
      await mkdir(target, { recursive: true });
      await atomicWrite(join(target, 'document.yjs'), Y.encodeStateAsUpdate(document));
      const deck = snapshotDocument(document);
      await Promise.all([
        atomicWrite(join(target, 'theme.css'), deck.themeCss),
        atomicWrite(join(target, 'index.html'), standalone(deck)),
      ]);
      const deckId = deckIdFrom(documentName);
      if (deckId) {
        db.prepare('UPDATE decks SET title = ? WHERE id = ?').run(deck.title, deckId);
        touchDeck(db, deckId);
      }
    },
  });
}

async function atomicWrite(path: string, contents: string | Uint8Array): Promise<void> {
  const temporary = `${path}.tmp`;
  await writeFile(temporary, contents);
  await rename(temporary, path);
}

function standalone(deck: ReturnType<typeof snapshotDocument>): string {
  const slides = deck.slidesHtml.replace(/\/api\/assets\/([\w-]+)/g, 'assets/$1');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(deck.title)}</title><link rel="stylesheet" href="../../runtime/reveal.css"><link rel="stylesheet" href="theme.css">
</head><body><div class="reveal"><div class="slides">${slides}</div></div><script src="../../runtime/reveal.js"></script><script>
Reveal.initialize({width:${deck.width},height:${deck.height},margin:0,center:false,hash:true,transition:${JSON.stringify(deck.transition)}});
</script></body></html>`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
