import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import { assetUrl, MAX_ASSET_BYTES, type AssetStore } from '../assets.ts';
import type { Auth } from '../auth/config.ts';
import { shareMail, type Mailer } from '../mail.ts';
import { signTicket, TICKET_TTL_MS, type DeckRole } from '../auth/ticket.ts';
import {
  canWrite,
  createDeck,
  deleteDeck,
  documentNameFor,
  getDeck,
  invitesOf,
  listDecksFor,
  membersOf,
  removeInvite,
  removeMember,
  renameDeck,
  roleFor,
  setMember,
  shareDeck,
} from '../decks.ts';

/**
 * The HTTP half of the server.
 *
 * It hangs off Hocuspocus's `onRequest` hook rather than living in a second
 * process: the socket and the API need the same database and the same session,
 * and a browser tab that can reach one can reach the other. `handleRequest`
 * returns whether it took the request, so the caller can let Hocuspocus answer
 * everything else.
 *
 * Two rules hold everywhere below. Every route resolves the session first and
 * answers 401 without one; and every route that names a deck resolves the
 * caller's role in it before doing anything, because "not a member" and "not
 * allowed" should be indistinguishable from outside — a 404 either way, so the
 * API cannot be used to discover which deck ids exist.
 */
export interface HttpOptions {
  db: DatabaseSync;
  auth: Auth;
  assets: AssetStore;
  mailer: Mailer;
  /** Where the application is served, for links inside messages. */
  baseURL: string;
  /** Signs socket tickets. Undefined disables the account API entirely. */
  secret: string | undefined;
}

export function createHttpHandler({ db, auth, assets, mailer, baseURL, secret }: HttpOptions) {
  const authHandler = toNodeHandler(auth);

  return async function handleRequest(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<boolean> {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const path = url.pathname;
    if (!path.startsWith('/api/')) return false;

    if (path.startsWith('/api/auth/')) {
      await authHandler(request, response);
      return true;
    }

    if (!secret) {
      send(response, 503, { error: 'this server has no accounts configured' });
      return true;
    }

    const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
    if (!session) {
      send(response, 401, { error: 'sign in first' });
      return true;
    }
    const user = session.user;

    const segments = path.split('/').filter(Boolean).slice(1); // after "api"

    /*
     * /api/assets/:id — an image on a slide.
     *
     * Access is the deck's, not the asset's: an unguessable id is what keeps a
     * URL from being typed, and the membership check is what decides whether it
     * may be read. Same 404 for "no such asset" and "not yours", like every
     * deck route above.
     */
    if (segments[0] === 'assets') {
      const asset = segments[1] ? assets.get(segments[1]) : undefined;
      if (!asset || !roleFor(db, asset.deckId, user.id)) {
        send(response, 404, { error: 'no such asset' });
        return true;
      }
      if ((request.method ?? 'GET') !== 'GET') {
        send(response, 405, { error: 'only GET' });
        return true;
      }

      const data = await assets.read(asset).catch(() => undefined);
      if (!data) {
        send(response, 404, { error: 'no such asset' });
        return true;
      }

      response.writeHead(200, {
        'Content-Type': asset.mime,
        'Content-Length': data.byteLength,
        // The id is the content: an asset is never rewritten, only replaced.
        'Cache-Control': 'private, max-age=31536000, immutable',
        // Served from the application's own origin, so it is worth being
        // explicit that this is a picture and nothing else: no sniffing into a
        // document, and nothing it names may be loaded.
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      });
      response.end(data);
      return true;
    }

    if (segments[0] !== 'decks') {
      send(response, 404, { error: 'no such endpoint' });
      return true;
    }

    const method = request.method ?? 'GET';
    const [, deckId, collection, member] = segments;

    // /api/decks
    if (!deckId) {
      if (method === 'GET') {
        send(response, 200, { decks: listDecksFor(db, user.id) });
        return true;
      }
      if (method === 'POST') {
        const body = await readJson(request);
        const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'Untitled deck';
        send(response, 201, { deck: createDeck(db, { title, ownerId: user.id }) });
        return true;
      }
      send(response, 405, { error: `${method} not allowed here` });
      return true;
    }

    const deck = getDeck(db, deckId);
    const role = deck ? roleFor(db, deckId, user.id) : undefined;
    if (!deck || !role) {
      send(response, 404, { error: 'no such deck' });
      return true;
    }

    // /api/decks/:id
    if (!collection) {
      if (method === 'GET') {
        send(response, 200, {
          deck,
          role,
          members: membersOf(db, deckId),
          invites: invitesOf(db, deckId),
        });
        return true;
      }
      if (method === 'PATCH') {
        if (!canWrite(role)) return forbidden(response);
        const body = await readJson(request);
        if (typeof body.title === 'string' && body.title.trim()) renameDeck(db, deckId, body.title.trim());
        send(response, 200, { deck: getDeck(db, deckId) });
        return true;
      }
      if (method === 'DELETE') {
        if (role !== 'owner') return forbidden(response);
        // Its images go with it, or "delete" would mean "forget the name of"
        // and leave the bytes on disk for as long as the server lives.
        assets.removeDeck(deckId);
        deleteDeck(db, deckId);
        send(response, 200, { deleted: deckId });
        return true;
      }
      send(response, 405, { error: `${method} not allowed here` });
      return true;
    }

    // /api/decks/:id/ticket — what the browser presents to the socket.
    if (collection === 'ticket' && method === 'POST') {
      const token = signTicket(secret, {
        deckId,
        userId: user.id,
        name: user.name || user.email,
        role,
        exp: Date.now() + TICKET_TTL_MS,
      });
      send(response, 200, { token, role, room: documentNameFor(deckId) });
      return true;
    }

    // /api/decks/:id/assets — uploading an image
    if (collection === 'assets' && method === 'POST') {
      if (!canWrite(role)) return forbidden(response);

      const body = await readBody(request, MAX_ASSET_BYTES);
      if (!body) {
        send(response, 413, { error: `images are limited to ${MAX_ASSET_BYTES / (1024 * 1024)} MB` });
        return true;
      }

      const result = await assets.put({
        deckId,
        userId: user.id,
        mime: request.headers['content-type'] ?? '',
        data: body,
      });

      if (!result.ok) {
        send(response, result.reason === 'size' ? 413 : 415, { error: REFUSALS[result.reason] });
        return true;
      }

      send(response, 201, {
        asset: {
          id: result.asset.id,
          url: assetUrl(result.asset.id),
          bytes: result.asset.bytes,
          // Measured by decoding it, so the editor sizes the element from what
          // the server actually stored rather than from what the browser
          // guessed — they differ whenever an enormous photograph is scaled.
          width: result.width,
          height: result.height,
        },
      });
      return true;
    }

    // /api/decks/:id/members
    if (collection === 'members') {
      if (role !== 'owner') return forbidden(response);

      if (method === 'POST') {
        const body = await readJson(request);
        const email = typeof body.email === 'string' ? body.email.trim() : '';
        const invitedRole: DeckRole = body.role === 'editor' ? 'editor' : 'viewer';
        if (!email.includes('@')) {
          send(response, 400, { error: 'that is not an email address' });
          return true;
        }
        if (email.toLowerCase() === user.email.toLowerCase()) {
          send(response, 400, { error: 'you already own this deck' });
          return true;
        }

        const result = shareDeck(db, { deckId, email, role: invitedRole, invitedBy: user.id });

        // Sharing that nobody is told about is not sharing: without this, an
        // invitation sits in a table until the person happens to visit, and a
        // colleague who does have an account has no idea a deck arrived.
        const message = shareMail({
          deckTitle: deck.title,
          sharedBy: user.name || user.email,
          sharedByEmail: user.email,
          role: invitedRole,
          url: `${baseURL}/#/edit?id=${deckId}`,
          hasAccount: result.kind === 'member',
        });
        const notified = await mailer
          .send({ to: email, ...message })
          .then(() => true)
          .catch((cause: unknown) => {
            // The access is already granted; a message that did not go out is
            // worth logging and not worth failing the request over.
            console.error(`[mail] could not tell ${email} about ${deckId}:`, cause);
            return false;
          });

        send(response, 200, {
          result: result.kind,
          notified,
          members: membersOf(db, deckId),
          invites: invitesOf(db, deckId),
        });
        return true;
      }

      if (method === 'PATCH' && member) {
        const body = await readJson(request);
        const next: DeckRole = body.role === 'editor' ? 'editor' : 'viewer';
        setMember(db, deckId, member, next);
        send(response, 200, { members: membersOf(db, deckId) });
        return true;
      }

      if (method === 'DELETE' && member) {
        // One route for both, because from the sharing dialog they are one
        // action: stop this address having access.
        if (member.includes('@')) removeInvite(db, deckId, member);
        else removeMember(db, deckId, member);
        send(response, 200, { members: membersOf(db, deckId), invites: invitesOf(db, deckId) });
        return true;
      }
    }

    send(response, 404, { error: 'no such endpoint' });
    return true;
  };
}

const REFUSALS: Record<'type' | 'size' | 'corrupt', string> = {
  type: 'that is not an image this server accepts (PNG, JPEG, GIF or WebP)',
  size: `images are limited to ${MAX_ASSET_BYTES / (1024 * 1024)} MB`,
  corrupt: 'that file could not be read as an image',
};

function forbidden(response: ServerResponse): boolean {
  send(response, 403, { error: 'you do not have permission to do that' });
  return true;
}

function send(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payload),
  });
  response.end(payload);
}

/** Bounded, because an unbounded body on an unauthenticated route is a way in. */
const MAX_BODY_BYTES = 64 * 1024;

/** The whole body, or undefined if it goes over the limit. */
async function readBody(request: IncomingMessage, limit: number): Promise<Buffer | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of request) {
    size += (chunk as Buffer).byteLength;
    // Stop reading rather than buffering a body that is already refused.
    if (size > limit) return undefined;
    chunks.push(chunk as Buffer);
  }

  return Buffer.concat(chunks);
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new Error('request body too large');
    chunks.push(chunk as Buffer);
  }

  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
  } catch {
    return {};
  }
}
