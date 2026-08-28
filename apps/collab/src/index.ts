import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyFile, mkdir } from 'node:fs/promises';
import { Server } from '@hocuspocus/server';
import { getMigrations } from 'better-auth/db/migration';
import { createAssetStore } from './assets.ts';
import { createSocketAuth, warnIfOpen } from './auth.ts';
import { createAuth } from './auth/config.ts';
import { openDatabase } from './db.ts';
import { createHttpHandler } from './http/index.ts';
import { createStaticHandler } from './http/static.ts';
import { createMailer, smtpFromEnv } from './mail.ts';
import { createPersistence } from './persistence.ts';

/**
 * The collaboration server: a relay, a database, and — since accounts — the
 * smallest amount of application logic that lets it refuse someone.
 *
 * It still knows nothing about slides. Documents are opaque CRDT state, exactly
 * as before; what was added is a notion of who owns one and who was invited to
 * it, which is the least a server can know and still be able to say no. Clients
 * remain authoritative over their own documents and keep working with this
 * process down.
 *
 * Composition is assembled here rather than inside the modules that define the
 * pieces, so the whole shape of the server is readable in one file.
 */
/**
 * Node reads `.env` itself, so there is no dotenv here. Both locations are
 * tried because the process is started by pnpm from `apps/collab` while the
 * file a person edits lives at the root of the workspace — and having to know
 * that is not a good first five minutes.
 *
 * The real environment wins over the file. `process.loadEnvFile` overwrites
 * what is already set, which is the wrong way round: it means a `.env` written
 * for a laptop silently overrides the variables a test run, a container or a
 * service manager passed in deliberately — including which database to use and
 * which mail account to send from.
 */
const environment = { ...process.env };
for (const candidate of ['.env', fileURLToPath(new URL('../../../.env', import.meta.url))]) {
  try {
    process.loadEnvFile(candidate);
  } catch {
    // Not there. That is a normal way to run this.
  }
}
Object.assign(process.env, environment);

const port = Number(process.env.COLLAB_PORT ?? 1234);
const file = process.env.COLLAB_DB ?? '.data/collab.sqlite';
const secret = process.env.AUTH_SECRET;
const roomToken = process.env.COLLAB_TOKEN;
const baseURL = process.env.BETTER_AUTH_URL ?? 'http://localhost:5173';
const signup = process.env.AUTH_SIGNUP === 'invite-only' ? 'invite-only' : 'open';
const deckDirectory = process.env.DECK_DIR ?? '.data/decks';
await installRevealRuntime(deckDirectory);

const db = openDatabase({ file });
// Beside the database by default, because the two are one backup.
const assets = createAssetStore({ db, directory: deckDirectory });

const mailer = createMailer({
  smtp: smtpFromEnv(process.env),
  from: process.env.MAIL_FROM ?? 'openslides <openslides@localhost>',
  spoolDirectory: process.env.MAIL_SPOOL ?? '.data/mail',
  devMailer: process.env.AUTH_DEV_MAILER === '1',
});

/**
 * Accounts exist only when this server can sign a session. Without a secret it
 * is the same single-player relay it was before this round — which is what
 * `pnpm dev` and every pre-accounts test expect.
 */
const auth = secret
  ? createAuth({
      db,
      mailer,
      secret,
      baseURL,
      signup,
      trustProxy: process.env.TRUST_PROXY === '1',
      rateLimit: process.env.AUTH_RATE_LIMIT !== 'off',
      extraOrigins: (process.env.AUTH_TRUSTED_ORIGINS ?? '').split(',').filter(Boolean),
    })
  : undefined;

if (auth) {
  // Better Auth's own tables, created the way its CLI would. Idempotent, and
  // the only way `:memory:` — which the browser tests use — ever has them.
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
}

warnIfOpen({ secret, roomToken });
if (!auth) console.warn('[collab] the deck API is disabled: no AUTH_SECRET.');

const handleRequest = auth
  ? createHttpHandler({ db, auth, assets, mailer, baseURL, secret })
  : undefined;

/*
 * With `WEB_ROOT` set this process is the whole product: the application, the
 * API and the socket on one origin, which is what lets the browser derive the
 * socket's address from the page it is on instead of being told.
 */
const webRoot = process.env.WEB_ROOT
  ? // Relative to the workspace root, for the same reason `.env` is looked for
    // there: the process is started by pnpm from `apps/collab`, and a path in a
    // configuration file means the place a person typed it.
    resolve(fileURLToPath(new URL('../../../', import.meta.url)), process.env.WEB_ROOT)
  : undefined;
const handleStatic = createStaticHandler({ root: webRoot });

const server = new Server({
  port,
  extensions: [createPersistence({ db, directory: deckDirectory })],
  onAuthenticate: createSocketAuth({ secret, roomToken }),
  onRequest: async ({ request, response }) => {
    // The API answers first: a deck route and an application route could
    // otherwise be the same path, and the API is the one with a spelling.
    if ((await handleRequest?.(request, response)) || (await handleStatic(request, response))) {
      // Hocuspocus writes its own welcome page unless the hook rejects; a
      // rejection with no error is how it is told the request was answered.
      return Promise.reject();
    }
  },
});

await server.listen();
console.log(`[collab] listening on ws://127.0.0.1:${port} (decks in ${deckDirectory})`);
if (webRoot) console.log(`[collab] serving the application from ${webRoot}`);
console.log(`[collab] mail: ${mailer.description}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    // Hocuspocus flushes each open document through the Database extension on
    // the way down, so a graceful stop is what keeps the last edits.
    void server.destroy().then(() => process.exit(0));
  });
}

async function installRevealRuntime(directory: string): Promise<void> {
  const runtime = resolve(directory, '..', 'runtime');
  await mkdir(runtime, { recursive: true });
  await Promise.all([
    copyFile(fileURLToPath(import.meta.resolve('reveal.js/dist/reveal.js')), resolve(runtime, 'reveal.js')),
    copyFile(fileURLToPath(import.meta.resolve('reveal.js/dist/reveal.css')), resolve(runtime, 'reveal.css')),
  ]);
}
