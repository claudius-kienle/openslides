import { Server } from '@hocuspocus/server';
import { createAuth, warnIfOpen } from './auth.ts';
import { createPersistence } from './persistence.ts';

/**
 * The collaboration server.
 *
 * It is a relay with a database attached, and that is the whole design: clients
 * are authoritative over their own documents, this process merges what they send
 * and hands the merged state to whoever connects next. It holds no application
 * logic, knows nothing about slides, and can be restarted mid-edit without
 * anyone losing work — the editors keep running on IndexedDB and re-sync when it
 * comes back.
 *
 * Extensions are assembled here rather than inside the modules that define them
 * so the composition is readable in one place.
 */
const port = Number(process.env.COLLAB_PORT ?? 1234);
const token = process.env.COLLAB_TOKEN;
const file = process.env.COLLAB_DB ?? '.data/collab.sqlite';

warnIfOpen(token);

const server = new Server({
  port,
  extensions: [createPersistence({ file })],
  onAuthenticate: createAuth({ token }),
});

await server.listen();
console.log(`[collab] listening on ws://127.0.0.1:${port} (documents in ${file})`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    // Hocuspocus flushes each open document through the Database extension on
    // the way down, so a graceful stop is what keeps the last edits.
    void server.destroy().then(() => process.exit(0));
  });
}
