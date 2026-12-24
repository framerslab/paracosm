/**
 * What typing and the arrow keys do in a field that holds one of a leader's
 * six scores, for Studio's leaders and for a leader edited on Run.
 *
 * @module paracosm/dashboard/quickstart/first-screen/scoreField
 */

/** How much Up and Down move a trait's figure. */
export const TRAIT_STEP = 0.05;

/** A trait's figure moved by one step of the arrow keys, from where it stands, held to 0 and 1. */
export function steppedTrait(value: number, by: 1 | -1): number {
  const next = Math.round((value + by * TRAIT_STEP) * 1e6) / 1e6;
  return Math.min(1, Math.max(0, next));
}

/**
 * What a trait field's typed text writes: a figure ("0.5", ".5" and "0." are
 * figures), the trait's removal for an empty field (each trait is optional),
 * or nothing yet for a draft such as ".".
 */
export function traitWrite(raw: string): { figure: number } | 'clear' | null {
  if (raw === '') return 'clear';
  if (/^(\d+\.?\d*|\.\d+)$/.test(raw)) return { figure: Number(raw) };
  return null;
}
