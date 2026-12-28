/**
 * Whether a pool of twins answers the inventory as its assigned profiles
 * say. The report holds figures and the published ones to read them beside.
 * It passes and fails nothing: the thresholds are the caller's.
 *
 * It is fidelity to an assignment. It says nothing about any real person.
 *
 * @module paracosm/engine/conversation-twin/fidelity-report
 */

import { traitZone } from '../traits/index.js';
import { FIDELITY_ANCHORS } from './fidelity-anchors.js';
import { IPIP_HEXACO_240 } from './ipip-hexaco-240.js';
import { DEFAULT_PATIENCE } from './patience.js';
import { scaleReliability } from './reliability.js';
import { zOfPercentile } from './sample.js';
import { inventoryScale, type InventoryResult, type TraitScore } from './score-inventory.js';
import { mean, pearson, sampleSd, spearman } from './statistics.js';
import type { NormTable, PublishedAnchor, ScaleNorm } from './types.js';

/** What a twin was given: the fields of a `TraitProfileDraw`, or of a twin written by hand. */
export interface AssignedProfile {
  /** Percentiles by domain id. A domain left out counts as the middle, 0.5. */
  personality: Readonly<Record<string, number>>;
  /** The Patience percentile. Left out, it counts as the middle too. */
  facets?: { patience?: number };
}

/** One trait of one twin. */
export interface TwinTraitFidelity {
  /** The assigned percentile. */
  assigned: number;
  /** The assigned percentile as a z-score. */
  assignedZ: number;
  /** The measured score in the norm's standard deviations from the norm's mean. */
  measuredZ: number;
  /** Where the assigned percentile lies for the cue translator: at or below 0.35, at or above 0.65, or between. */
  zone: 'low' | 'mid' | 'high';
  /**
   * How far the measured score is from the norm's mean on the assigned side,
   * in norm standard deviations. Under 0 it is on the other side. NaN for a
   * trait assigned to the middle, which has no side.
   */
  towardAssigned: number;
}

/** One twin, in the pool's order. */
export interface TwinFidelity {
  /** By domain id, and `patience` for the facet. */
  traits: Record<string, TwinTraitFidelity>;
}

/** Two administrations of one domain. */
export interface DomainRetest {
  /** Pearson's r between the first scores and the second across the pool. */
  r: number;
  /** Mean distance between a twin's two scores, on the answer scale. */
  meanAbsoluteShift: number;
}

/** One domain across the pool. */
export interface DomainFidelity {
  /** Cronbach's alpha of the domain's items. */
  alpha: number;
  /** McDonald's omega of the domain's items. */
  omega: number;
  /** Spearman's rho between assigned percentile and measured score. */
  spearmanRho: number;
  /** Standard deviation of the measured z-scores over that of the assigned ones. Under 1 the answers are more alike than the profiles. */
  varianceRatio: number;
  /** Mean of measured z less assigned z. Above 0 the pool answers higher than it was assigned. */
  shift: number;
  retest?: DomainRetest;
}

/** The pool as a whole. */
export interface PoolFidelity {
  /** Mean correlation of each domain's assigned z with its own measured z. */
  convergent: number;
  /** Mean correlation of each domain's assigned z with the measured z of every other domain, signs kept. */
  discriminant: number;
  /** `convergent` less `discriminant`. */
  convergentMinusDiscriminant: number;
  /**
   * Mean `shift` of the five domains whose high end is the desirable one.
   * Emotionality is not among them: its high pole "lacks the undesirable and
   * pathological connotations" of Neuroticism (Ashton, Lee and Goldberg 2007,
   * p. 1517). Its own shift is in its domain's row.
   */
  desirabilitySkew: number;
  /**
   * Of all pairs of a plus-keyed and a minus-keyed item in one facet, the
   * share a twin agreed with both of: an answer above the scale's middle, 4
   * or 5 of 5, to two statements that say opposite things.
   */
  bothPolesAgreement: number;
  /** Pearson's r between the pool's correlations of its measured domains and the norm's. */
  structure: number;
  /**
   * With a second administration: the standard deviation of a twin's two
   * answers to one item, averaged over items and twins.
   */
  retest?: { itemSd: number };
}

/** What {@link traitFidelityReport} returns. */
export interface FidelityReport {
  /** Id of the norm. */
  norm: string;
  /** Twins in the pool. */
  n: number;
  twins: TwinFidelity[];
  /** By domain id. */
  domains: Record<string, DomainFidelity>;
  pool: PoolFidelity;
  /** Published figures, each under the name of the statistic it is read beside. None is a pass mark. */
  anchors: readonly PublishedAnchor[];
}

/** Domains a respondent looks better for scoring high on. */
const DESIRABLE_HIGH: readonly string[] = [
  'honestyHumility', 'extraversion', 'agreeableness', 'conscientiousness', 'openness',
];

const INVENTORY = IPIP_HEXACO_240;
const DOMAINS = INVENTORY.domains.map((domain) => domain.id);

/** A score as a z-score in the norm; NaN when the norm has no figures for it. */
function zInNorm(score: TraitScore, norm: ScaleNorm | undefined): number {
  return norm ? (score.mean - norm.mean) / norm.sd : Number.NaN;
}

function twinTrait(assigned: number, measuredZ: number): TwinTraitFidelity {
  const zone = traitZone(assigned);
  return {
    assigned,
    assignedZ: zOfPercentile(assigned),
    measuredZ,
    zone,
    towardAssigned: zone === 'mid' ? Number.NaN : zone === 'high' ? measuredZ : -measuredZ,
  };
}

function twinFidelity(result: InventoryResult, profile: AssignedProfile, norm: NormTable): TwinFidelity {
  const traits: Record<string, TwinTraitFidelity> = {};
  for (const id of DOMAINS) {
    traits[id] = twinTrait(profile.personality[id] ?? 0.5, zInNorm(result.domains[id], norm.domains[id]));
  }
  traits.patience = twinTrait(
    profile.facets?.patience ?? DEFAULT_PATIENCE, zInNorm(result.facets.patience, norm.facets.patience),
  );
  return { traits };
}

/** See {@link PoolFidelity.bothPolesAgreement}. */
function bothPolesAgreement(pool: readonly InventoryResult[]): number {
  const middle = (INVENTORY.scale.min + INVENTORY.scale.max) / 2;
  const facets = INVENTORY.facets.map((facet) => {
    const items = INVENTORY.items.filter((item) => item.facet === facet.id);
    const ids = (keyed: '+' | '-') => items.filter((item) => item.keyed === keyed).map((item) => item.id);
    return { plus: ids('+'), minus: ids('-') };
  });
  let agreed = 0;
  let pairs = 0;
  for (const { answers } of pool) {
    const said = new Set(answers.filter(({ value }) => Number(value) > middle).map(({ id }) => id));
    const yes = (ids: readonly string[]) => ids.filter((id) => said.has(id)).length;
    for (const { plus, minus } of facets) {
      agreed += yes(plus) * yes(minus);
      pairs += plus.length * minus.length;
    }
  }
  return pairs > 0 ? agreed / pairs : Number.NaN;
}

/** The mean standard deviation of the two answers to one item: their distance over the square root of 2. */
function itemSd(first: readonly InventoryResult[], second: readonly InventoryResult[]): number {
  return mean(first.flatMap(({ answers }, twin) => {
    const again = new Map(second[twin].answers.map(({ id, value }) => [id, Number(value)]));
    return answers.map(({ id, value }) => Math.abs(Number(value) - (again.get(id) ?? Number.NaN)) / Math.SQRT2);
  }));
}

function requireInventory(results: readonly InventoryResult[], what: string): void {
  for (const { instrument } of results) {
    if (instrument !== INVENTORY.id) throw new Error(`${what} holds answers to ${instrument}; profiles are assigned on ${INVENTORY.id}`);
  }
}

/**
 * Compare what a pool of twins answered on the IPIP-HEXACO with the profiles
 * they were assigned. `pool[i]` and `assigned[i]` are the same twin.
 *
 * Every measured z-score is taken from the result's mean and the norm given
 * here. A figure the pool does not decide is NaN, which no threshold is met
 * by and which JSON writes as null: a correlation, alpha or omega with fewer
 * than three twins or where one side is the same for all of them, a variance
 * ratio when every twin was assigned the same percentile, and each mean that
 * takes such a figure in. A variance ratio of 0 is a result: the twins were
 * assigned different scores and gave one.
 *
 * @param retest The same twins' results from a second administration, in the
 * same order. Left out, the report has no retest figures.
 * @throws Error when the lists differ in length, when a result is of another
 * inventory, and when the norm is.
 */
export function traitFidelityReport(
  pool: readonly InventoryResult[],
  assigned: readonly AssignedProfile[],
  norm: NormTable,
  retest?: readonly InventoryResult[],
): FidelityReport {
  if (assigned.length !== pool.length) throw new Error(`${assigned.length} assigned profiles for ${pool.length} results`);
  if (retest && retest.length !== pool.length) throw new Error(`${retest.length} retest results for ${pool.length} results`);
  if (norm.instrument !== INVENTORY.id) throw new Error(`norm "${norm.id}" is of ${norm.instrument}, not ${INVENTORY.id}`);
  requireInventory(pool, 'the pool');
  requireInventory(retest ?? [], 'the retest');

  const twins = pool.map((result, i) => twinFidelity(result, assigned[i], norm));
  const column = (field: 'assigned' | 'assignedZ' | 'measuredZ', id: string) => twins.map((twin) => twin.traits[id][field]);
  const responses = pool.map((result) => result.answers);

  const domainRetest = (id: string, second: readonly InventoryResult[]): DomainRetest => {
    const before = pool.map((result) => result.domains[id].mean);
    const after = second.map((result) => result.domains[id].mean);
    return { r: pearson(before, after), meanAbsoluteShift: mean(before.map((value, i) => Math.abs(value - after[i]))) };
  };

  const domains: Record<string, DomainFidelity> = {};
  for (const id of DOMAINS) {
    const { alpha, omega } = scaleReliability(responses, inventoryScale(INVENTORY, id));
    const spread = sampleSd(column('assignedZ', id));
    domains[id] = {
      alpha,
      omega,
      spearmanRho: spearman(column('assigned', id), column('measuredZ', id)),
      varianceRatio: spread > 0 ? sampleSd(column('measuredZ', id)) / spread : Number.NaN,
      shift: mean(column('measuredZ', id)) - mean(column('assignedZ', id)),
      ...(retest ? { retest: domainRetest(id, retest) } : {}),
    };
  }

  const across = (a: string, b: string) => pearson(column('assignedZ', a), column('measuredZ', b));
  const convergent = mean(DOMAINS.map((id) => across(id, id)));
  const discriminant = mean(DOMAINS.flatMap((a) => DOMAINS.filter((b) => b !== a).map((b) => across(a, b))));
  return {
    norm: norm.id,
    n: pool.length,
    twins,
    domains,
    pool: {
      convergent,
      discriminant,
      convergentMinusDiscriminant: convergent - discriminant,
      desirabilitySkew: mean(DESIRABLE_HIGH.map((id) => domains[id].shift)),
      bothPolesAgreement: bothPolesAgreement(pool),
      structure: pearson(
        norm.correlations.map(({ a, b }) => pearson(column('measuredZ', a), column('measuredZ', b))),
        norm.correlations.map(({ r }) => r),
      ),
      ...(retest ? { retest: { itemSd: itemSd(pool, retest) } } : {}),
    },
    anchors: FIDELITY_ANCHORS,
  };
}
