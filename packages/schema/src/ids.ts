/**
 * Document ids. Deliberately opaque strings: nothing may parse meaning out of
 * them, so the generator can be swapped without touching the document model.
 *
 * Built from `crypto.getRandomValues` rather than `crypto.randomUUID`, which
 * exists only in a *secure context*. That distinction is invisible during
 * development — `localhost` counts as secure — and then the whole editor fails
 * to render the first time it is opened over plain HTTP from another device on
 * the network, which is exactly how someone checks it on their phone.
 */
export function newId(prefix: string): string {
  return `${prefix}_${randomHex(6)}`;
}

/** Twelve hex characters, the same width the previous UUID slice produced. */
function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
