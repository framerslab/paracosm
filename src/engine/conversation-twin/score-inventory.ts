/**
 * Scoring a trait inventory.
 *
 * @module paracosm/engine/conversation-twin/score-inventory
 */

import { normalCdf } from './normal.js';
import { keyedValue, readAnswers, type ItemResponse } from './responses.js';
import { mean } from './statistics.js';
import type { Inventory, InventoryId, NormTable, ScaleKey, ScaleNorm } from './types.js';

/** A facet's or a domain's score. */
export interface TraitScore {
  /** On the inventory's answer scale, minus-keyed items reversed. */
  mean: number;
  /** The mean in the norm's standard deviations from the norm's mean. NaN when no norm covers the score. */
  z: number;
  /** The share of a normal distribution below `z`, 0 to 1. NaN when `z` is. */
  percentile: number;
}

/** What {@link scoreInventory} returns. */
export interface InventoryResult {
  instrument: InventoryId;
  /** Id of the norm the z-scores are in; absent when none was given. */
  norm?: string;
  /** By domain id. */
  domains: Record<string, TraitScore>;
  /** By facet id. Empty for an inventory without facets. */
  facets: Record<string, TraitScore>;
  /** The answers as given, in the inventory's order. */
  answers: ItemResponse[];
}

/** A mean against its norm. */
function scored(value: number, norm: ScaleNorm | undefined): TraitScore {
  const z = norm ? (value - norm.mean) / norm.sd : Number.NaN;
  return { mean: value, z, percentile: normalCdf(z) };
}

/**
 * Score every facet and domain of an inventory. A facet is the mean of its
 * items after the minus-keyed ones are reversed; a domain is the mean of its
 * facets, or of its items when the inventory has no facets.
 *
 * With a norm, each score is also a z-score in it and a percentile. The
 * percentile takes the norm for normally distributed, which is what turns a
 * published mean and standard deviation into one.
 *
 * @param norm A norm of the same inventory. Left out, for the observer form,
 * which has none, the scores are means and the rest is NaN.
 * @throws Error when an item has no answer, two, or one off the scale, when
 * an answer is to no item, and when the norm is another inventory's.
 */
export function scoreInventory(answers: readonly ItemResponse[], inv: Inventory, norm?: NormTable): InventoryResult {
  if (norm && norm.instrument !== inv.id) {
    throw new Error(`norm "${norm.id}" is of ${norm.instrument}, and the answers are to ${inv.id}`);
  }
  const read = readAnswers(inv.id, inv.items, answers);
  const keyed = (item: Inventory['items'][number]) => keyedValue(Number(read.get(item.id)), item.keyed, inv.scale);

  const facets: Record<string, TraitScore> = {};
  for (const facet of inv.facets) {
    const items = inv.items.filter((item) => item.facet === facet.id);
    facets[facet.id] = scored(mean(items.map(keyed)), norm?.facets[facet.id]);
  }
  const domains: Record<string, TraitScore> = {};
  for (const domain of inv.domains) {
    const parts = inv.facets.length > 0
      ? inv.facets.filter((facet) => facet.domain === domain.id).map((facet) => facets[facet.id].mean)
      : inv.items.filter((item) => item.domain === domain.id).map(keyed);
    domains[domain.id] = scored(mean(parts), norm?.domains[domain.id]);
  }
  return {
    instrument: inv.id,
    ...(norm ? { norm: norm.id } : {}),
    domains,
    facets,
    answers: inv.items.map(({ id }) => ({ id, value: Number(read.get(id)) })),
  };
}

/**
 * The scoring key of one domain or facet of an inventory, for
 * `scaleReliability`.
 *
 * @throws Error when the inventory has no domain or facet of that id.
 */
export function inventoryScale(inv: Inventory, id: string): ScaleKey {
  const trait = [...inv.domains, ...inv.facets].find((candidate) => candidate.id === id);
  if (!trait) throw new Error(`${inv.id} has no domain or facet ${id}`);
  return {
    id,
    name: trait.name,
    min: inv.scale.min,
    max: inv.scale.max,
    items: inv.items
      .filter((item) => item.domain === id || item.facet === id)
      .map((item) => ({ id: item.id, keyed: item.keyed })),
  };
}
