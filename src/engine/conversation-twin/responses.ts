/**
 * Answers to items, checked against the items before anything is scored.
 *
 * @module paracosm/engine/conversation-twin/responses
 */

import type { Item, ItemKeying, ItemScale } from './types.js';

/** One answer. */
export interface ItemResponse {
  /** Id of the item, or of a questionnaire's repeat rule. */
  id: string;
  /** The number chosen, as given and before any reversing, or the words of an answer in words. */
  value: number | string;
  /** On an answer to an item asked again: the id of that item. */
  repeats?: string;
}

/** How many faults an error lists. */
const FAULTS_SHOWN = 10;

/** An answer turned so that a higher number means more of what the item's scale is about. */
export function keyedValue(value: number, keyed: ItemKeying, scale: { min: number; max: number }): number {
  return keyed === '-' ? scale.min + scale.max - value : value;
}

/** What is wrong with an answer on its scale; undefined when nothing is. */
export function valueFault(scale: ItemScale, value: unknown): string | undefined {
  if (scale.kind === 'text') {
    return typeof value === 'string' && value.trim() !== '' ? undefined : 'needs an answer in words';
  }
  const fits = typeof value === 'number' && Number.isInteger(value) && value >= scale.min && value <= scale.max;
  return fits ? undefined : `needs a whole number from ${scale.min} to ${scale.max}, not ${JSON.stringify(value)}`;
}

/** Throws one error that lists the faults, when there are any. */
export function refuseAnswers(instrument: string, faults: readonly string[]): void {
  if (faults.length === 0) return;
  const more = faults.length > FAULTS_SHOWN ? `; and ${faults.length - FAULTS_SHOWN} more` : '';
  throw new Error(`answers to ${instrument} cannot be scored: ${faults.slice(0, FAULTS_SHOWN).join('; ')}${more}`);
}

/**
 * The answers by item id. A score of what happens to be there would pass
 * for a score of the whole, so an item without an answer is refused, as are
 * an answer off its scale, a second answer and an answer to no item.
 *
 * @throws Error listing the faults by item id.
 */
export function readAnswers(
  instrument: string, items: readonly Item[], answers: readonly ItemResponse[], optional: ReadonlySet<string> = new Set(),
): Map<string, number | string> {
  const byId = new Map(items.map((item) => [item.id, item]));
  const read = new Map<string, number | string>();
  const faults: string[] = [];
  for (const { id, value } of answers) {
    const item = byId.get(id);
    if (!item) {
      faults.push(`${id} is not one of its items`);
      continue;
    }
    if (read.has(id)) faults.push(`${id} is answered twice`);
    const fault = valueFault(item.scale, value);
    if (fault) faults.push(`${id} ${fault}`);
    read.set(id, value);
  }
  for (const { id } of items) {
    if (!read.has(id) && !optional.has(id)) faults.push(`${id} has no answer`);
  }
  refuseAnswers(instrument, faults);
  return read;
}
