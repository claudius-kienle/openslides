import type { PeerUser } from '@openslides/core';

/**
 * Who you are.
 *
 * There are two answers, and both produce the same `PeerUser` — which is what
 * the shape was written for. Signed in, it is the account: a stable id and the
 * name on it. Signed out, it is a name and a colour chosen once and kept in
 * `localStorage`, because the local-first path has no account and still needs
 * presence to have something to show.
 *
 * The colour is picked here in both cases. It is a display detail, nobody
 * should have to choose one, and deriving it from the account id means the same
 * person is the same colour in every deck and on every device.
 */
const STORAGE_KEY = 'openslides-identity';

/**
 * Distinguishable at a glance, and readable with white text on top — the avatar,
 * the cursor and the selection outline all use the same colour.
 */
const COLOURS = [
  '#e11d48',
  '#db2777',
  '#7c3aed',
  '#2563eb',
  '#0891b2',
  '#059669',
  '#ca8a04',
  '#ea580c',
];

const NAMES = ['Ada', 'Bo', 'Cy', 'Dot', 'Eli', 'Fen', 'Gil', 'Hal', 'Ida', 'Jo', 'Kit', 'Lou'];

/**
 * The signed-in identity. Derived, not stored: an account already has an id and
 * a name, and a second copy of them in `localStorage` would only be a way for
 * the two to disagree.
 */
export function accountIdentity(account: { id: string; name?: string | null; email: string }): PeerUser {
  return {
    id: account.id,
    name: account.name?.trim() || (account.email.split('@')[0] as string),
    colour: COLOURS[hash(account.id) % COLOURS.length] as string,
  };
}

/** Stable, and spread across the palette — `id.length` would not be. */
function hash(value: string): number {
  let result = 0;
  for (const character of value) result = (result * 31 + character.charCodeAt(0)) >>> 0;
  return result;
}

export function loadIdentity(): PeerUser {
  const stored = read();
  if (stored) return stored;

  const identity: PeerUser = {
    id: crypto.randomUUID(),
    name: `${pick(NAMES)} ${String(Math.floor(Math.random() * 90) + 10)}`,
    colour: pick(COLOURS),
  };
  save(identity);
  return identity;
}

export function saveIdentity(patch: Partial<PeerUser>): PeerUser {
  const next = { ...loadIdentity(), ...patch };
  save(next);
  return next;
}

function read(): PeerUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PeerUser>;
    // A partially-written or hand-edited value would otherwise surface as an
    // avatar with no name and an undefined colour.
    return parsed.id && parsed.name && parsed.colour ? (parsed as PeerUser) : null;
  } catch {
    // Private browsing, a disabled storage permission, or malformed JSON: an
    // identity is not worth failing to open the editor over.
    return null;
  }
}

function save(identity: PeerUser): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
  } catch {
    // Same reasoning: the session simply gets a fresh identity next time.
  }
}

function pick<T>(values: readonly T[]): T {
  return values[Math.floor(Math.random() * values.length)] as T;
}
