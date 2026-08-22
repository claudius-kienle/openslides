import type { PeerUser } from '@openslides/core';

/**
 * Who you are, until there are accounts.
 *
 * A name and a colour, chosen once and kept in `localStorage`. This is
 * deliberately the whole of it: identity is round 4's job, and inventing a
 * half-way version here — a login form, a users table — would be work thrown
 * away. What matters now is that presence has *something* stable to show, and
 * that the shape it hands the editor (`PeerUser`) is the shape a real account
 * will produce later.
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
