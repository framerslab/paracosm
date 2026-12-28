/**
 * The order things are asked and run in. Every order is drawn from a seed,
 * the twin's id and what it is for, so it is the same for each agent and in
 * a second run, and another twin gets another one.
 *
 * @module paracosm/runtime/conversation-twin/item-order
 */

import { SeededRng } from '../../engine/core/rng.js';
import type { Inventory, Item, Questionnaire } from '../../engine/conversation-twin/index.js';

/** One item as it is asked. */
export interface AskedItem {
  /** The id its answer goes under. */
  id: string;
  item: Item;
  /** On an item asked again: the id it was first asked under. */
  repeats?: string;
}

/** A stream of random numbers of its own for one order. */
function streamFor(seed: string, twinId: string, index: number, purpose: string): SeededRng {
  return SeededRng.forDraw(0, index, JSON.stringify([seed, twinId]), `conversation-twin-${purpose}`);
}

/** A copy in random order (Fisher and Yates). */
function shuffled<T>(items: readonly T[], rng: SeededRng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The order the agents run in. It does not depend on the order they are given in. */
export function armOrder(seed: string, twinId: string, agentIds: readonly string[]): string[] {
  return shuffled([...agentIds].sort(), streamFor(seed, twinId, 0, 'run-order'));
}

/**
 * A questionnaire's items in the order of one session: the rated ones mixed,
 * then the repeated one, then those answered in words, which ask about the
 * ratings. The item to repeat is never the last of the rated ones, so its two
 * answers do not stand side by side.
 */
export function questionnaireOrder(q: Questionnaire, seed: string, twinId: string, session: number): AskedItem[] {
  const rng = streamFor(seed, twinId, session, q.id);
  const all = q.items.map((item): AskedItem => ({ id: item.id, item }));
  const rated = shuffled(all.filter(({ item }) => item.scale.kind === 'rating'), rng);
  const again: AskedItem[] = [];
  if (q.repeat) {
    const { id, from } = q.repeat;
    const { item } = rng.pick(rated.slice(0, -1).filter((candidate) => from.includes(candidate.id)));
    again.push({ id, item, repeats: item.id });
  }
  return [...rated, ...again, ...all.filter(({ item }) => item.scale.kind === 'text')];
}

/**
 * An inventory's items in the order of one administration: rounds of one
 * item a domain, each round mixed, so any batch of three or more spans
 * several domains.
 */
export function inventoryOrder(inventory: Inventory, seed: string, twinId: string, index: number): AskedItem[] {
  const rng = streamFor(seed, twinId, index, inventory.id);
  const decks = inventory.domains.map(({ id }) => shuffled(inventory.items.filter((item) => item.domain === id), rng));
  const rounds = Math.max(...decks.map((deck) => deck.length));
  return Array.from({ length: rounds }, (_, round) => shuffled(decks.flatMap((deck) => deck.slice(round, round + 1)), rng))
    .flat()
    .map((item) => ({ id: item.id, item }));
}
