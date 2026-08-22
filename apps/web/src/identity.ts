import type { PeerUser } from '@openslides/core';

/**
 * Who you are.
 *
 * Presence needs a name and a colour; an account has a name. The colour is
 * chosen here rather than by the person, because nobody wants to be asked, and
 * deriving it from the account id means the same person is the same colour in
 * every deck, in every browser, for everyone looking at them.
 *
 * Nothing is stored. This used to keep an anonymous identity in `localStorage`
 * for the account-free path; with every deck belonging to an account there is
 * no such path, and a second copy of a name the server already has would only
 * be a way for the two to disagree.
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
