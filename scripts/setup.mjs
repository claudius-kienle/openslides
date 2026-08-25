import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const envFile = new URL('../.env', import.meta.url);
const exampleFile = new URL('../.env.example', import.meta.url);

// A service manager or container may provide the secret directly. In that case
// there is no reason to leave another copy of it in the checkout.
if (process.env.AUTH_SECRET) process.exit(0);

let contents;
try {
  contents = await readFile(envFile, 'utf8');
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
  contents = await readFile(exampleFile, 'utf8');
}

const assignment = contents.match(/^AUTH_SECRET=(.*)$/m);
if (!assignment) throw new Error('.env must contain an AUTH_SECRET= entry');
if (assignment[1].trim()) process.exit(0);

const secret = randomBytes(32).toString('base64');
contents = contents.replace(/^AUTH_SECRET=.*$/m, `AUTH_SECRET=${secret}`);
await writeFile(envFile, contents, { mode: 0o600 });
console.log('[setup] generated AUTH_SECRET in .env');
