/**
 * Pieces the two questionnaires share: the way the source items are
 * credited, and the four satisfaction pairs both of them ask.
 *
 * @module paracosm/engine/conversation-twin/questionnaire-items
 */

import { BORSCI_2023, CONTINUANCE_MODEL, GEFEN_STRAUB_2004, SCHMIDMAIER_2024 } from './sources.js';
import type { Item, ItemKeying, ItemSource, RatingScale } from './types.js';

/** Credit for an item of the BUS-11, by its number there. */
export function busSource(item: number, wording: string): ItemSource {
  return { instrument: 'BUS-11', item: String(item), wording, ...BORSCI_2023 };
}

/** Credit for an item of the PETS, by its code there. */
export function petsSource(item: string, wording: string): ItemSource {
  return { instrument: 'PETS', item, wording, ...SCHMIDMAIER_2024 };
}

/**
 * Credit for an item of the expectation-confirmation model. `CI`, `SAT` and
 * `CON` number the continuance, satisfaction and confirmation items. "BLS"
 * in the wording is the system that reprint studied, the Blackboard Learning
 * System; it prints `CI1` to `CI3` as `CITI1` to `CITI3`. Its third is not
 * the 2001 paper's, which asks about wishing to stop and is reverse-scored;
 * the wording and the keying here are the reprint's.
 */
export function continuanceSource(item: string, wording: string): ItemSource {
  return { instrument: 'expectation-confirmation model', item, wording, ...CONTINUANCE_MODEL };
}

/** Credit for an item of the social presence scale, by its code there. */
export function presenceSource(item: string, wording: string): ItemSource {
  return { instrument: 'social presence scale', item, wording, ...GEFEN_STRAUB_2004 };
}

/** Credit for an item written here, with what it is about. */
export function ownWording(about: string, url = 'https://github.com/framerslab/paracosm/issues/541'): ItemSource {
  return { instrument: 'own wording', citation: about, url };
}

/** The four pairs of words of the satisfaction scale, in printed order. */
const SATISFACTION_PAIRS = [
  ['very dissatisfied', 'very satisfied'],
  ['very displeased', 'very pleased'],
  ['very frustrated', 'very contented'],
  ['absolutely terrible', 'absolutely delighted'],
] as const;

/**
 * The satisfaction differential: one question answered between four pairs
 * of words, 1 to 7.
 *
 * @param ids      Item ids, one per pair.
 * @param question What the person is asked about.
 * @param adapted  What was changed from the source's question.
 */
export function satisfactionItems(
  ids: readonly [string, string, string, string],
  question: string,
  adapted: string,
): Item[] {
  return SATISFACTION_PAIRS.map(([low, high], index): Item => {
    const scale: RatingScale = { kind: 'rating', min: 1, max: 7, anchors: { 1: low, 7: high } };
    const pair = `${low.charAt(0).toUpperCase()}${low.slice(1)}/${high.charAt(0).toUpperCase()}${high.slice(1)}.`;
    return {
      id: ids[index],
      text: question,
      scale,
      source: continuanceSource(
        `SAT${index + 1}`,
        `How do you feel about your overall experience of BLS use? ${pair}`,
      ),
      label: 'validated',
      adapted,
      licence: 'cited; permission not confirmed',
      keyed: '+',
    };
  });
}

/** Scale entries for a list of plus-keyed items. */
export function plusKeyed(ids: readonly string[]): { id: string; keyed: ItemKeying }[] {
  return ids.map((id): { id: string; keyed: ItemKeying } => ({ id, keyed: '+' }));
}
