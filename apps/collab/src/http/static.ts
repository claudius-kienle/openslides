import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, normalize, resolve, sep } from 'node:path';

/**
 * The built application, served by the process that already owns the socket and
 * the API.
 *
 * Not a convenience. The browser derives the collaboration socket from the page
 * it was served by, and the session cookie is first-party only while the API
 * shares that origin — so "where does the app live" and "where does the server
 * live" have to have one answer. A second static host would reintroduce both
 * problems the same-origin rule exists to remove.
 *
 * Unset, this does nothing and the server is the API-and-socket process it was
 * before — which is what `pixi run dev` wants, because Vite is serving the
 * application then and proxying both paths here.
 */
export interface StaticOptions {
  /** Directory of the built application. Unset disables static serving. */
  root: string | undefined;
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  // Chrome ignores a manifest served as anything else, and the icons with it.
  '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

function contentType(path: string): string {
  const dot = path.lastIndexOf('.');
  return (dot === -1 ? undefined : CONTENT_TYPES[path.slice(dot).toLowerCase()]) ?? 'application/octet-stream';
}

export function createStaticHandler({ root }: StaticOptions) {
  const base = root ? resolve(root) : undefined;

  return async function handleStatic(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<boolean> {
    if (!base) return false;
    if (request.method !== 'GET' && request.method !== 'HEAD') return false;

    const url = new URL(request.url ?? '/', 'http://localhost');
    const resolved = await resolveFile(base, decodeURIComponent(url.pathname));
    if (!resolved) return false;
    const { file, fallback } = resolved;

    /*
     * Vite fingerprints everything under `assets/`, so those files may be
     * cached forever and the entry document may not be cached at all — it is
     * what names the current fingerprints.
     */
    const immutable = !fallback && url.pathname.startsWith('/assets/');

    response.writeHead(200, {
      'content-type': contentType(file),
      'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff',
    });

    if (request.method === 'HEAD') {
      response.end();
      return true;
    }

    await new Promise<void>((done) => {
      const stream = createReadStream(file);
      stream.on('error', () => {
        // The file existed a moment ago; a redeploy in between is the realistic
        // cause. Nothing useful can be said this late — the headers are gone.
        response.end();
        done();
      });
      stream.on('end', done);
      stream.pipe(response);
    });

    return true;
  };
}

/**
 * The file a request names, or the application's entry document.
 *
 * The fallback is what makes a deep link work: every route in this application
 * is a hash, so the server is only ever asked for `/` — but a stale bookmark, a
 * trailing path or a future non-hash route should still reach the app rather
 * than a 404 from a process that has never heard of routes.
 */
async function resolveFile(
  base: string,
  pathname: string,
): Promise<{ file: string; fallback: boolean } | undefined> {
  const candidate = resolve(join(base, normalize(pathname)));

  // `normalize` collapses `..`, and this rejects whatever survives it: without
  // the check, `/../../etc/passwd` is served by a process that can read it.
  if (candidate !== base && !candidate.startsWith(base + sep)) return undefined;

  if (await isFile(candidate)) return { file: candidate, fallback: false };

  const index = join(base, 'index.html');
  return (await isFile(index)) ? { file: index, fallback: true } : undefined;
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}
