/**
 * A cited address as a page may link to it: an absolute http or https
 * address. A citation's address comes from a model's report or from a file a
 * visitor opened, so anything else (a `javascript:` or `data:` address, a
 * relative path, words) is no link.
 *
 * @module paracosm/dashboard/shared/webAddress
 */

/** The address, trimmed, when it is an absolute http or https address; '' otherwise. */
export function webAddress(value: unknown): string {
  if (typeof value !== 'string') return '';
  const address = value.trim();
  try {
    const { protocol } = new URL(address);
    return protocol === 'http:' || protocol === 'https:' ? address : '';
  } catch {
    return '';
  }
}
