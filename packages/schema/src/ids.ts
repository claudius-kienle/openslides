/**
 * Document ids. Deliberately opaque strings: nothing may parse meaning out of
 * them, so the generator can be swapped without touching the document model.
 */
export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}
