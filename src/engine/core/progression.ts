import type { Agent, WorldMetrics, TurnEvent, SimulationState, HexacoProfile, TurnOutcome } from './state.js';
import { HEXACO_TRAITS } from './state.js';
import { SeededRng } from './rng.js';
import type { ProgressionHookContext } from '../types.js';
import { ageInYears, unitsToYears } from './time-unit.js';

// Trait activation profiles per department role (Tett & Burnett 2003)
const ROLE_ACTIVATIONS: Record<string, Partial<HexacoProfile>> = {
  medical:     { conscientiousness: 0.7, emotionality: 0.6, agreeableness: 0.6 },
  engineering: { conscientiousness: 0.9, openness: 0.3 },
  agriculture: { conscientiousness: 0.6, agreeableness: 0.7, openness: 0.5 },
  psychology:  { agreeableness: 0.8, emotionality: 0.7, openness: 0.6 },
  governance:  { extraversion: 0.7, honestyHumility: 0.6 },
};

export { ROLE_ACTIVATIONS };

/**
 * Per-trait outcome-pull magnitudes covering all six HEXACO axes.
 *
 * Values are small (≤ 0.03) so combined with leader-pull (0.02) and
 * role-pull (0.01) the per-turn rate cap (±0.05) is still reachable but
 * not routinely exceeded. Each entry is anchored in trait-activation
 * research so the drift reads as plausible personality evolution rather
 * than arbitrary numerical churn.
 *
 * Citations:
 *   Openness ↔ exploration success — Silvia & Sanders 2010
 *   Conscientiousness ↔ discipline under failure — Roberts et al. 2006
 *   Extraversion reward sensitivity — Smillie et al. 2012
 *   Agreeableness ↔ cooperation under abundance — Graziano et al. 2007
 *   Emotionality activation under threat — Lee & Ashton 2004
 *   Honesty-Humility ↔ strategic behavior — Hilbig & Zettler 2009
 */
function outcomePullForTrait(trait: keyof HexacoProfile, outcome: TurnOutcome): number {
  switch (trait) {
    case 'openness':
      if (outcome === 'risky_success') return 0.03;
      if (outcome === 'risky_failure') return -0.04;
      if (outcome === 'conservative_failure') return 0.02;
      return 0;
    case 'conscientiousness':
      if (outcome === 'risky_failure') return 0.03;
      if (outcome === 'conservative_success') return 0.02;
      return 0;
    case 'extraversion':
      // bold call paid off reinforces assertive command presence
      if (outcome === 'risky_success') return 0.02;
      // public embarrassment after bold call
      if (outcome === 'risky_failure') return -0.02;
      return 0;
    case 'agreeableness':
      // team coordination worked
      if (outcome === 'conservative_success') return 0.02;
      // interpersonal friction after loss
      if (outcome === 'risky_failure') return -0.02;
      return 0;
    case 'emotionality':
      // crisis heightens anxiety/empathy (Lee & Ashton 2004 Table 1)
      if (outcome === 'risky_failure') return 0.03;
      if (outcome === 'conservative_failure') return 0.02;
      return 0;
    case 'honestyHumility':
      // survivors-write-history: bold wins erode transparent attribution
      if (outcome === 'risky_success') return -0.02;
      // measured honesty rewarded
      if (outcome === 'conservative_success') return 0.02;
      return 0;
    default:
      return 0;
  }
}

/**
 * Apply personality drift to all promoted colonists. Deterministic from inputs.
 * Three forces: leader pull, role pull, outcome pull.
 */
export function applyPersonalityDrift(
  colonists: Agent[],
  commanderHexaco: HexacoProfile,
  turnOutcome: TurnOutcome | null,
  timeDelta: number,
  turn: number,
  time: number,
): void {
  for (const c of colonists) {
    if (!c.health.alive || !c.promotion) continue;

    const dept = c.promotion.department;
    const activation = ROLE_ACTIVATIONS[dept] ?? {};

    for (const trait of HEXACO_TRAITS) {
      let pull = 0;

      // Leader pull: traits converge toward commander (Van Iddekinge 2023)
      pull += (commanderHexaco[trait] - c.hexaco[trait]) * 0.02;

      // Role pull: department role activates specific traits (Tett & Burnett 2003)
      if (activation[trait] !== undefined) {
        pull += (activation[trait]! - c.hexaco[trait]) * 0.01;
      }

      // Outcome pull: success/failure reinforces or punishes traits.
      // Covers all six HEXACO axes; see outcomePullForTrait for the
      // per-trait table and peer-reviewed citations.
      if (turnOutcome) {
        pull += outcomePullForTrait(trait, turnOutcome);
      }

      // Rate cap and bounds
      const delta = Math.max(-0.05, Math.min(0.05, pull)) * timeDelta;
      c.hexaco[trait] = Math.max(0.05, Math.min(0.95, c.hexaco[trait] + delta));
    }

    c.hexacoHistory.push({ turn, time, hexaco: { ...c.hexaco } });
  }
}

/**
 * Apply outcome-pull drift to the commander's HEXACO profile.
 *
 * Unlike {@link applyPersonalityDrift} which runs on promoted agents,
 * the commander has no leader to pull them (they ARE the leader) and no
 * department role to activate. Only outcome-pull applies. The pull is
 * scaled by the turn's length and then capped at ±0.05, so one turn moves
 * a leader's trait at most 0.05 however long the turn: capped first and
 * scaled after, one safe success moved conscientiousness 0.16 on a Mars
 * turn of eight years, and two outcomes turned one Mars preset into the
 * other (#248). Bounds [0.05, 0.95], as for agents. A promoted agent's
 * pull is still capped per time unit and then scaled.
 *
 * Mutates `leaderHexaco` and `history` in place. Callers should push a
 * baseline snapshot `{ turn: 0, time, hexaco: {...initial} }` onto
 * `history` BEFORE the first call so downstream consumers of
 * `history[0]` see the starting baseline, not the first drifted state.
 */
export function driftCommanderHexaco(
  leaderHexaco: HexacoProfile,
  outcome: TurnOutcome | null,
  timeDelta: number,
  turn: number,
  time: number,
  history: Array<{ turn: number; time: number; hexaco: HexacoProfile }>,
): void {
  for (const trait of HEXACO_TRAITS) {
    let pull = 0;
    if (outcome) pull += outcomePullForTrait(trait, outcome);
    const delta = Math.max(-0.05, Math.min(0.05, pull * timeDelta));
    leaderHexaco[trait] = Math.max(0.05, Math.min(0.95, leaderHexaco[trait] + delta));
  }
  history.push({ turn, time, hexaco: { ...leaderHexaco } });
}

/**
 * The chance that the chosen option succeeds.
 *
 * Options declare only whether they are risky; the event declares
 * `riskSuccessProbability`, the risky option's chance. The run's state
 * moves that chance (morale above 0.7 adds 0.1, a food store above 12
 * months adds 0.05 in a run that carries one, a population above 150
 * takes 0.05), within 0.1 and 0.9. A safe option halves the risky
 * option's chance of failure, so it always has the better chance and can
 * still fail: `(1 + risky) / 2`, between 0.55 and 0.95.
 */
export function outcomeSuccessChance(
  isRisky: boolean,
  riskSuccessProbability: number,
  metrics: WorldMetrics,
): number {
  let prob = riskSuccessProbability;
  if (metrics.morale > 0.7) prob += 0.1;
  // A food store adds to the odds only in a run that carries one.
  if (typeof metrics.foodMonthsReserve === 'number' && metrics.foodMonthsReserve > 12) prob += 0.05;
  if (metrics.population > 150) prob -= 0.05;
  prob = Math.max(0.1, Math.min(0.9, prob));
  return isRisky ? prob : (1 + prob) / 2;
}

function outcomeClass(isRisky: boolean, riskSuccessProbability: number, metrics: WorldMetrics, rng: SeededRng): TurnOutcome {
  // One draw per event, the same for both leaders of a pair run; it meets
  // the chosen option's own chance, so on one draw a risky option can fail
  // where a safe one succeeds.
  const success = rng.chance(outcomeSuccessChance(isRisky, riskSuccessProbability, metrics));
  if (isRisky && success) return 'risky_success';
  if (isRisky && !success) return 'risky_failure';
  if (!isRisky && success) return 'conservative_success';
  return 'conservative_failure';
}

/**
 * The option a decision chose: its `selectedOptionId` when that names one of
 * the event's options (by id, or by label written where the id goes, in any
 * case), else the first option whose id or label the decision's text names;
 * undefined when it names none. An id the event does not offer never stands
 * for the safe option.
 */
export function resolveChosenOption(
  selectedOptionId: string | undefined,
  decisionText: string,
  options: ReadonlyArray<{ id: string; label: string }>,
): string | undefined {
  const field = (selectedOptionId ?? '').trim().toLowerCase();
  if (field) {
    const named = options.find(o => o.id.toLowerCase() === field || o.label.trim().toLowerCase() === field);
    if (named) return named.id;
  }
  const text = (decisionText || '').toLowerCase();
  return options.find(o => (o.id.length > 0 && text.includes(o.id.toLowerCase()))
    || (o.label.trim().length > 0 && text.includes(o.label.trim().toLowerCase())))?.id;
}

/**
 * Classify turn outcome as risky/conservative success/failure from the
 * decision text: the decision is risky when it names the risky option.
 * An event with no risky option passes '' (or a blank label), which names
 * nothing, so the decision is safe. Deterministic from seed + decision text.
 */
export function classifyOutcome(
  decisionText: string,
  riskyOption: string,
  riskSuccessProbability: number,
  metrics: WorldMetrics,
  rng: SeededRng,
): TurnOutcome {
  const marker = riskyOption.trim().toLowerCase();
  const isRisky = marker.length > 0 && decisionText.toLowerCase().includes(marker);
  return outcomeClass(isRisky, riskSuccessProbability, metrics, rng);
}

/**
 * Classify turn outcome using structured option ID.
 * Preferred over text-based classifyOutcome.
 */
export function classifyOutcomeById(
  selectedOptionId: string,
  options: Array<{ id: string; isRisky: boolean }>,
  riskSuccessProbability: number,
  metrics: WorldMetrics,
  rng: SeededRng,
): TurnOutcome {
  const selected = options.find(o => o.id === selectedOptionId);
  const isRisky = selected?.isRisky ?? false;
  return outcomeClass(isRisky, riskSuccessProbability, metrics, rng);
}

/**
 * A yearly probability held over `years` years: `1 - (1 - pYear)^years`.
 * A turn of eight years at 1 percent a year is 7.7 percent; a month at 8
 * percent a year is 0.69 percent. No cap: the rate means what it says
 * however long the turn.
 */
export function turnHazard(pYear: number, years: number): number {
  if (!(pYear > 0) || !(years > 0)) return 0;
  if (pYear >= 1) return 1;
  return 1 - Math.pow(1 - pYear, years);
}

/**
 * How far a colony's morale stands between collapse (0.2 and under) and
 * full content (1), as a share from 0 to 1 that the birth and partnership
 * rates read. It follows a smooth S-curve, `3t^2 - 2t^3` with
 * `t = (morale - 0.2) / 0.8`: flat at both ends, so a collapsing colony
 * and a thriving one keep close to the rates they had when these rolls
 * read morale against a single level, and steepest in the middle, where a
 * leader's choices move morale most (a colony losing 0.15 of morale a turn
 * ends near 0.6, one gaining 0.3 a turn ends near 1). Morale 0.4 gives
 * 0.156, 0.6 gives 0.5, 0.8 gives 0.844 and 0.9 gives 0.957. A morale that
 * is not a number reads as collapse, as it did against the old levels.
 */
export function moraleShare(morale: number): number {
  if (!Number.isFinite(morale)) return 0;
  const t = Math.max(0, Math.min(1, (morale - 0.2) / 0.8));
  return t * t * (3 - 2 * t);
}

/**
 * The base yearly birth rate: 0.02 in a colony short of food (six months
 * of food or less), else from 0.02 at collapse to 0.08 at full morale
 * along {@link moraleShare}. Morale 0.6 gives 0.05 and 0.9 gives 0.077.
 * It replaces a rate of 0.08 over morale 0.4 and 0.02 under it, a level
 * a colony reached only near collapse, so births read morale over the whole range a
 * run reaches with no step anywhere in it.
 */
export function yearlyBirthRate(morale: number, fedEnough: boolean): number {
  return fedEnough ? 0.02 + 0.06 * moraleShare(morale) : 0.02;
}

/**
 * The base yearly partnership rate: from 0.03 at collapse to 0.10 at full
 * morale along {@link moraleShare}. Morale 0.6 gives 0.065 and 0.9 gives
 * 0.097. It replaces a rate of 0.10 over morale 0.35 and 0.03 under it, a
 * level a colony reached only near collapse, so partnerships read morale over the whole range a run reaches with no
 * step anywhere in it.
 */
export function yearlyPartnershipRate(morale: number): number {
  return 0.03 + 0.07 * moraleShare(morale);
}

/**
 * A person's yearly chance of dying of despair, from age 18:
 * `0.05 * (0.5 + emotionality) * (1 - mood)^5`, where `mood` is the lower
 * of the person's psych score and the colony's morale. A person despairs
 * from their own low psych or from living in a colony whose morale is
 * low, whichever is worse, and emotional people more readily. The fifth
 * power keeps the chance near zero while mood is high and lets it climb
 * as mood falls: about one in two million a year at 0.9, one in two
 * thousand at 0.6, 0.004 at 0.4, 0.016 at 0.2 and 0.05 at 0 (for an
 * emotionality of one half). At psych 0.1 and under it stays close to the
 * old `(0.2 - psych) * 0.25` (0.0295 against 0.025 at 0.1, 0.05 for both
 * at 0), and it opens with no step where the old rate began at psych 0.2.
 * A morale that is not a number leaves psych alone to set the mood.
 */
export function yearlyDespairRate(psychScore: number, morale: unknown, emotionality: number): number {
  const psych = Number.isFinite(psychScore) ? psychScore : 1;
  const mood = typeof morale === 'number' && Number.isFinite(morale) ? Math.min(psych, morale) : psych;
  const low = 1 - Math.max(0, Math.min(1, mood));
  return 0.05 * (0.5 + emotionality) * Math.pow(low, 5);
}

/**
 * How a despair death reads in the event log. The chance reads the lower
 * of psych and morale ({@link yearlyDespairRate}), so the description names
 * the one that drove it: the colony's morale where it is under the
 * person's psych, else the person's own decline. A morale that is not a
 * number leaves the person's decline.
 */
export function despairDeathDescription(age: number, psychScore: number, morale: unknown): string {
  const psych = psychScore.toFixed(2);
  if (typeof morale === 'number' && Number.isFinite(morale) && morale < psychScore) {
    return `died at age ${age} of despair in a colony at morale ${morale.toFixed(2)} (psych ${psych})`;
  }
  return `died at age ${age} of prolonged psychological decline (psych ${psych})`;
}

/** Accident weight by department: who is more often in harm's way. */
const ROLE_ACCIDENT_WEIGHT: Record<string, number> = {
  engineering: 1.5,
  medical: 1.2,
  agriculture: 1.0,
  science: 0.9,
  psychology: 0.6,
  governance: 0.5,
};

/** Each cause of death's chance for one person over one turn. */
export interface CauseHazards {
  natural: number;
  radiation: number;
  starvation: number;
  despair: number;
  fracture: number;
  accident: number;
}

/**
 * The supply level a colony holds: the geometric mean, over the supplies
 * its scenario declares as sustaining its people (`sustains` in
 * `world.metrics` and `world.capacities`), of each supply's amount against
 * its amount on landing day. 1 on landing day and for as long as no
 * outcome or decision moves a supply; above 1 where the colony has built,
 * under 1 where a supply ran down. A supply at or under zero counts as a
 * billionth of its landing amount. A run whose scenario declares no such
 * supply, and a saved state that holds no landing amounts, read 1.
 */
export function supplyLevel(
  metrics: Readonly<Record<string, unknown>>,
  landingSupplies: Readonly<Record<string, number>> | undefined,
): number {
  if (!landingSupplies) return 1;
  let logs = 0;
  let count = 0;
  for (const [key, landing] of Object.entries(landingSupplies)) {
    const now = metrics[key];
    if (typeof now !== 'number' || !Number.isFinite(now) || !(landing > 0)) continue;
    logs += Math.log(Math.max(now / landing, 1e-9));
    count++;
  }
  return count === 0 ? 1 : Math.exp(logs / count);
}

/**
 * What a supply level makes of the yearly age and accident rates: they
 * divide by it, within a half and double. A colony holding half its
 * landing supplies loses its old and has its accidents at twice the rate;
 * one holding twice as much, at half.
 */
export function supplyRateFactor(level: number): number {
  return Math.max(0.5, Math.min(2, 1 / Math.max(level, 1e-9)));
}

/**
 * Each cause of death's chance for `agent` over a turn of `years` years,
 * from its yearly rate and the state it reads:
 *
 * - natural: 1, 3, 8 and 20 percent a year from ages 60, 70, 80 and 90,
 *   times `supplyFactor`;
 * - radiation cancer: 0.004 a year for each sievert of cumulative dose
 *   above 0.5, from age 30;
 * - starvation: `(1 - foodMonthsReserve) * 0.15` a year while the colony
 *   holds under a month of food;
 * - despair: `0.05 * (0.5 + emotionality) * (1 - mood)^5` a year, where
 *   mood is the lower of psych and the colony's morale, from age 18
 *   ({@link yearlyDespairRate});
 * - fracture: `(60 - boneDensityPct) * 0.003` a year under 60 percent
 *   bone density, from age 40;
 * - accident: 0.003 a year times the department's weight, from age 18,
 *   times `supplyFactor`.
 *
 * `supplyFactor` is {@link supplyRateFactor} of the colony's
 * {@link supplyLevel} at the step; 1 when the caller passes none.
 */
export function causeHazards(
  agent: Agent,
  metrics: Readonly<Record<string, unknown>>,
  ageYears: number,
  years: number,
  supplyFactor = 1,
): CauseHazards {
  const health = agent.health;
  let natural = 0;
  if (ageYears >= 90) natural = 0.20;
  else if (ageYears >= 80) natural = 0.08;
  else if (ageYears >= 70) natural = 0.03;
  else if (ageYears >= 60) natural = 0.01;
  natural *= supplyFactor;

  const doseSv = (health.cumulativeRadiationMsv ?? 0) / 1000;
  const radiation = ageYears >= 30 ? 0.004 * Math.max(0, doseSv - 0.5) : 0;

  const food = metrics.foodMonthsReserve;
  const starvation = typeof food === 'number' && food < 1 ? (1 - food) * 0.15 : 0;

  const despair = ageYears >= 18
    ? yearlyDespairRate(health.psychScore, metrics.morale, agent.hexaco.emotionality)
    : 0;

  const bone = health.boneDensityPct;
  const fracture = ageYears >= 40 && typeof bone === 'number' && bone < 60 ? (60 - bone) * 0.003 : 0;

  const accident = ageYears >= 18
    ? 0.003 * (ROLE_ACCIDENT_WEIGHT[agent.core.department ?? 'science'] ?? 1.0) * supplyFactor
    : 0;

  return {
    natural: turnHazard(natural, years),
    radiation: turnHazard(radiation, years),
    starvation: turnHazard(starvation, years),
    despair: turnHazard(despair, years),
    fracture: turnHazard(fracture, years),
    accident: turnHazard(accident, years),
  };
}

/**
 * The most steps one turn runs: a run's time per turn can be any number,
 * and each step walks the whole roster, so the work of a turn stays
 * bounded. A century outlasts everyone the turn began with.
 */
export const MAX_YEAR_STEPS = 100;

/**
 * The steps a turn of `years` years runs as: a year each for the whole
 * years it spans, then one step for the part of a year left over. A turn
 * shorter than a year is one step of its own length, and a turn with no
 * time in it is one step of none. An eight-year Mars turn is eight steps
 * of a year; a month of Atlas Lab is one step of a twelfth. A turn that
 * would take more than {@link MAX_YEAR_STEPS} folds the years past them
 * into its last step, whose rates compound over them.
 */
export function yearSteps(years: number): number[] {
  if (!Number.isFinite(years)) return [0];
  if (!(years > 0)) return [years];
  // Within a nanoyear of a whole year counts as that year, so twelve
  // months summed in floating point are one step, not one and a sliver.
  const whole = Math.floor(years + 1e-9);
  const rest = years - whole;
  const hasRest = rest > 1e-9;
  if (whole + (hasRest ? 1 : 0) > MAX_YEAR_STEPS) {
    const ones: number[] = new Array(MAX_YEAR_STEPS - 1).fill(1);
    return [...ones, years - (MAX_YEAR_STEPS - 1)];
  }
  const steps: number[] = new Array(whole).fill(1);
  if (hasRest) steps.push(rest);
  return steps.length ? steps : [years];
}

/**
 * How far colony morale pulls each person's psych score a year, per unit
 * of morale away from one half: at morale 0.2 a person loses 0.06 a year,
 * at 0.8 gains 0.06. It outweighs a partner and outside contacts (0.03 a
 * year together), so a colony held at low morale wears even its partnered
 * people down to where the despair roll reads them; at 0.1 a year the
 * pull and those comforts cancelled at morale 0.2 and nobody partnered
 * ever fell.
 */
export const MORALE_PULL_PER_YEAR = 0.2;

/**
 * Where the yearly settling holds the morale of a content colony. With the
 * average psych over 0.7 and no food or life-support pressure, a year moves
 * morale a tenth of the way to 0.6 and adds 0.03 ({@link settleMorale}),
 * and the two balance at `0.6 + 10 * 0.03`. The years after a decision
 * pull back, a tenth a year, whatever it added above this level, so a gain
 * eases from here on ({@link moraleAfterGain}).
 */
export const MORALE_OF_A_CONTENT_COLONY = 0.9;

/**
 * Morale after a gain of `gain` (over 0), before the floor and the ceiling.
 *
 * A gain that ends at or under {@link MORALE_OF_A_CONTENT_COLONY} adds in
 * full. The part of a gain above that level closes a share of the gap left
 * to 1, `1 - e^(-part / 0.1)`: 0.05 closes 39 percent of the gap, 0.1
 * closes 63 percent, 0.15 closes 78 percent, and each further 0.069 halves
 * what is left. So a larger gain always ends higher, none reaches 1, and
 * two gains land where one gain of their sum lands.
 *
 * Without the easing a gain would add in full up to 1 and stop there: a
 * content colony begins an eight-year Mars turn at 0.943 at most and one
 * decision's adopted effects alone bring up to 0.15, so morale would end
 * most turns at exactly 1 whatever the leader chose, and the ceiling would
 * cut what was left of every choice. A loss moves in full.
 */
export function moraleAfterGain(morale: number, gain: number): number {
  const lifted = morale + gain;
  if (lifted <= MORALE_OF_A_CONTENT_COLONY) return lifted;
  const from = Math.max(morale, MORALE_OF_A_CONTENT_COLONY);
  return 1 - (1 - from) * Math.exp(-(lifted - from) / (1 - MORALE_OF_A_CONTENT_COLONY));
}

/**
 * Run all between-turn progression: aging, mortality, births, careers,
 * health degradation, resource production. All deterministic from seed.
 *
 * `timeDelta` is in the scenario's unit. Ages, experience and every
 * yearly rate are in years: `yearsPerUnit` (default: the state's
 * `metadata.yearsPerUnit`, else 1) converts the step, so a month of Atlas
 * Lab ages its people a twelfth of a year and rolls a twelfth of a
 * year's births and deaths.
 *
 * A turn runs as the steps {@link yearSteps} gives: each whole year it
 * spans is a step of its own, which ages people a year, adds a year's
 * dose, moves psych a year's worth and rolls every yearly chance once on
 * dice of its own, then settles the colony's morale with that year's
 * pressures and death shock ({@link settleMorale}), so one eight-year
 * turn gives the chances and the morale eight one-year turns give. A
 * step shorter than a year rolls `1 - (1 - rate)^years`.
 */
export function progressBetweenTurns(
  state: SimulationState,
  timeDelta: number,
  turnRng: SeededRng,
  progressionHook?: (ctx: ProgressionHookContext) => void,
  yearsPerUnit: number = state.metadata.yearsPerUnit ?? 1,
): { state: SimulationState; events: TurnEvent[] } {
  const events: TurnEvent[] = [];
  const time = state.metadata.currentTime;
  const colonists = state.agents.map(c => structuredClone(c));
  const metrics = structuredClone(state.metrics);
  const steps = yearSteps(timeDelta * yearsPerUnit);
  const turnStart = time - timeDelta;
  let elapsedYears = 0;
  let stepStart = turnStart;
  steps.forEach((years, step) => {
    elapsedYears += years;
    // The step's end in the scenario's time; the last step ends on the
    // turn's time exactly.
    const stepEnd = step === steps.length - 1
      ? time
      : turnStart + Math.round((elapsedYears / yearsPerUnit) * 1e9) / 1e9;
    const deathShock = progressStep({
      state, colonists, metrics, events, turnRng, progressionHook, yearsPerUnit,
      step, years,
      time: stepEnd,
      units: steps.length === 1 ? timeDelta : stepEnd - stepStart,
    });
    // 6. Morale drift, after each step: a turn of a year or less settles
    // once, however short; a longer one settles for each year it spans.
    settleMorale(colonists, metrics, deathShock, steps.length === 1 ? 1 : years);
    stepStart = stepEnd;
  });

  return {
    state: { ...state, agents: colonists, metrics, eventLog: [...state.eventLog, ...events] },
    events,
  };
}

/**
 * Settle the colony's morale after one step of a turn: it moves a tenth of
 * the way to 0.6 a year and takes the year's pressures (a food store under
 * six months -0.05, more people alive than the life support holds -0.08,
 * an average psych under 0.4 -0.06 or over 0.7 +0.03; food and life
 * support only in a run that carries them) and the step's death shock.
 *
 * `years` is how many years of settling the step takes. A turn of a year
 * or less is one step and takes one year's, however short, so a month of
 * Atlas Lab settles as a turn always has. A longer turn takes one for each
 * whole year it spans, as many as one-year turns over those years take:
 * the pressures act on the colony through the years between decisions,
 * not once for each decision. A step of `f` years other than one (the
 * part of a year a long turn ends with, or the years a turn past
 * {@link MAX_YEAR_STEPS} folds into its last step) takes what `f` yearly
 * settlings with the step's pressures held give: morale moves
 * `1 - 0.9^f` of the way to `0.6 + 10 * pressures`, where those pressures
 * hold it. For a content colony that level is 0.9
 * ({@link MORALE_OF_A_CONTENT_COLONY}): a turn of eight years that begins
 * at 1 ends at 0.943, not near 0.6.
 */
function settleMorale(colonists: Agent[], metrics: SimulationState['metrics'], deathShock: number, years: number): void {
  const aliveColonists = colonists.filter(c => c.health.alive);
  const avgPsych = aliveColonists.length ? aliveColonists.reduce((s, c) => s + c.health.psychScore, 0) / aliveColonists.length : 0.5;
  const psychPressure = avgPsych < 0.4 ? -0.06 : avgPsych > 0.7 ? 0.03 : 0;
  // Food and life support weigh on morale only in a run that carries them.
  const foodPressure = typeof metrics.foodMonthsReserve === 'number' && metrics.foodMonthsReserve < 6 ? -0.05 : 0;
  const popPressure = typeof metrics.lifeSupportCapacity === 'number' && aliveColonists.length > metrics.lifeSupportCapacity ? -0.08 : 0;
  if (years === 1) {
    metrics.morale = Math.max(0, Math.min(1, metrics.morale + (0.6 - metrics.morale) * 0.1 + foodPressure + popPressure + psychPressure + deathShock));
    return;
  }
  const held = 0.6 + (foodPressure + popPressure + psychPressure) * 10;
  metrics.morale = Math.max(0, Math.min(1, held + (metrics.morale - held) * Math.pow(0.9, years) + deathShock));
}

/** One step of a turn: what {@link progressBetweenTurns} runs for each year a turn spans. */
interface StepInput {
  state: SimulationState;
  /** The roster, changed in place; children born in the step join it. */
  colonists: Agent[];
  /** The run's metrics, changed in place (food, science). */
  metrics: SimulationState['metrics'];
  /** The turn's events; the step appends to them. */
  events: TurnEvent[];
  /** The turn's stream, for a child's name, id and traits and for the hook. */
  turnRng: SeededRng;
  progressionHook?: (ctx: ProgressionHookContext) => void;
  yearsPerUnit: number;
  /** The step's index in the turn, from 0. */
  step: number;
  /** The step's length in years. */
  years: number;
  /** The step's length in the scenario's unit. */
  units: number;
  /** The scenario's time at the step's end. */
  time: number;
}

/** Run one step of a turn and return the morale shock of its deaths: 0.04 a death when more than two people die in it. */
function progressStep(input: StepInput): number {
  const { state, colonists, metrics, events, turnRng, progressionHook, yearsPerUnit, step, years, units, time } = input;
  const turn = state.metadata.currentTurn;
  const ageOf = (c: Agent) => ageInYears(c, time, yearsPerUnit);
  /** A yearly chance over this step: the rate itself for a year, compounded for less. */
  const per = (rate: number) => turnHazard(rate, years);
  // Every roll that decides something about one person draws from a
  // stream of its own, keyed by the person, what is rolled for, the turn
  // and the step (SeededRng.forDraw), so two runs with the same seed roll
  // the same dice for the same person and one person's fate never moves
  // another person's dice. A person's fate differs between two runs only
  // where that run's world gave them a different chance. The first step's
  // key is the turn's own, so a turn of a year or less keeps its dice.
  // Where the scenario keeps one death die for a life
  // (`setup.mortalityDice: 'life'`, recorded in the state), the deaths roll
  // no die a step: each person keeps one die for each cause, keyed by the
  // seed, the person and the cause (SeededRng.forLife), and dies in the
  // step where their chance of having survived that cause falls to it.
  const seed = state.metadata.seed;
  const roll = (id: string, what: string) => SeededRng.forDraw(seed, turn, id, step === 0 ? what : `${what}@${step}`);
  const eventsBefore = events.length;

  // 1. Age all colonists (generic: experience, earth contacts)
  for (const c of colonists) {
    if (!c.health.alive) continue;
    c.career.yearsExperience += years;

    // Earth contacts decay
    if (c.social.earthContacts > 0 && roll(c.core.id, 'earth-contacts').chance(per(0.15))) {
      c.social.earthContacts = Math.max(0, c.social.earthContacts - 1);
    }
  }

  // 1b. Scenario-specific progression (radiation, bone density, etc.),
  // once a step, so the dose rises through a long turn as it does over
  // one-year turns.
  if (progressionHook) {
    const startTime = state.metadata.startTime;
    progressionHook({
      agents: colonists, timeDelta: units, time, turn, startTime, rng: turnRng,
      yearsDelta: years, yearsSinceStart: unitsToYears(time - startTime, yearsPerUnit), yearsPerUnit,
      // The world the hook reads, as copies it cannot write through.
      metrics: Object.freeze(structuredClone(metrics)),
      environment: Object.freeze(structuredClone(state.environment ?? {})),
    });
  }

  // 2. Mortality — multi-cause. Each cause independently rolls and
  // attributes a specific reason of death, so the dashboard can break
  // down "8 deaths: 3 starvation, 2 radiation cancer, 2 accidents,
  // 1 suicide" instead of reporting a faceless total. Each step reads
  // the age and the dose at its own end.
  const killColonist = (c: Agent, cause: string, description: string) => {
    if (!c.health.alive) return;
    const age = Math.floor(ageOf(c));
    c.health.alive = false;
    c.health.deathTime = time;
    c.health.deathCause = cause;
    c.narrative.lifeEvents.push({ time, event: `Died at age ${age} (${cause})`, source: 'kernel' });
    events.push({ turn, time, type: 'death', description: `${c.core.name}: ${description}`, agentId: c.core.id, cause });
  };

  // The colony's supplies against landing day, read once for everyone in
  // the step: the age and accident rates divide by the level.
  const supplyFactor = supplyRateFactor(supplyLevel(metrics, state.metadata.landingSupplies));
  const diceForLife = state.metadata.mortalityDice === 'life';

  for (const c of colonists) {
    if (!c.health.alive) continue;
    const exactAge = ageOf(c);
    // Whole years, for the descriptions.
    const age = Math.floor(exactAge);
    const h = causeHazards(c, metrics, exactAge, years, supplyFactor);
    const id = c.core.id;

    // Whether the person dies of `cause` in this step. A die a year: the
    // step's own die against the step's chance. A die for life: the
    // person's chance of having survived the cause so far takes this
    // step's chance, and the person dies when it falls to the die they
    // keep for that cause. Given that they lived to this step, their
    // chance of dying of it here is the step's chance either way.
    const dies = (cause: keyof CauseHazards): boolean => {
      if (!diceForLife) return roll(id, cause).chance(h[cause]);
      const survival = (c.health.survival ??= {});
      const after = (survival[cause] ?? 1) * (1 - h[cause]);
      survival[cause] = after;
      return SeededRng.forLife(seed, id, cause).next() >= after;
    };

    // 2a. Natural mortality (age-dependent)
    if (dies('natural')) {
      const cause = exactAge >= 80 ? 'natural causes' : 'age-related complications';
      killColonist(c, cause, `died at age ${age} of ${cause}`);
      continue;
    }

    // 2b. Radiation cancer: an excess hazard that grows with the dose,
    // a distinct story from natural aging. Adults only.
    if (dies('radiation')) {
      killColonist(c, 'radiation cancer',
        `died at age ${age} of radiation-induced cancer (cumulative ${Math.round(c.health.cumulativeRadiationMsv ?? 0)} mSv)`);
      continue;
    }

    // 2c. Starvation: a food reserve below a month puts everyone at risk;
    // the shortage is shared, not individual.
    if (dies('starvation')) {
      killColonist(c, 'starvation',
        `died at age ${age} of starvation (food reserve ${(metrics.foodMonthsReserve as number).toFixed(1)} months)`);
      continue;
    }

    // 2d. Despair: the lower of psych and colony morale, weighted by
    // emotionality (yearlyDespairRate).
    // Covered as a real phenomenon in long-duration isolation studies
    // (Antarctic, submarine crews, ISS).
    if (dies('despair')) {
      killColonist(c, 'despair', despairDeathDescription(age, c.health.psychScore, metrics.morale));
      continue;
    }

    // 2e. Bone-density fracture: below 60 percent bone density a fall
    // can be fatal where medical capacity is low. From age 40.
    if (dies('fracture')) {
      killColonist(c, 'fatal fracture',
        `died at age ${age} of a fall-induced fracture (bone density ${(c.health.boneDensityPct as number).toFixed(0)}%)`);
      continue;
    }

    // 2f. Baseline accident risk, weighted by department. A run with a
    // pressurized habitat (it carries that metric) has EVA and
    // life-support hazards; any other run has everyday ones.
    if (dies('accident')) {
      const descriptors = typeof metrics.pressurizedVolumeM3 === 'number'
        ? ['airlock failure', 'EVA accident', 'falling debris', 'pressure-suit tear', 'vehicle rollover']
        : ['equipment failure', 'vehicle accident', 'fall', 'electrical fault', 'workplace accident'];
      const descriptor = roll(id, 'accident-kind').pick(descriptors);
      const article = /^[aeiou]/i.test(descriptor) ? 'an' : 'a';
      killColonist(c, `accident: ${descriptor}`,
        `died at age ${age} in ${article} ${descriptor}`);
      continue;
    }
  }

  // 3a. Partnership formation — bridge between unpartnered adults with
  // compatible profiles. Without this, the only partnerships in the
  // sim are whatever the initial population generator seeded, and
  // every unpartnered colonist stays unpartnered for the whole run.
  // Compatibility is scored off HEXACO similarity (closer = higher
  // affinity) with a small Extraversion boost (extraverts initiate
  // more readily), at a rate that rises with morale (low-morale colonies
  // form fewer relationships; yearlyPartnershipRate). Deterministic from
  // seed.
  const unpartneredAdults = colonists.filter(c => c.health.alive
    && ageOf(c) >= 20
    && ageOf(c) <= 60
    && !c.social.partnerId);
  const partnerRate = yearlyPartnershipRate(metrics.morale);
  for (let i = 0; i < unpartneredAdults.length; i++) {
    const a = unpartneredAdults[i];
    if (a.social.partnerId) continue;
    if (!roll(a.core.id, 'partnership').chance(per(partnerRate * (0.5 + a.hexaco.extraversion)))) continue;
    // Pick a candidate: prefer HEXACO-compatible colonist of similar age
    const candidates = unpartneredAdults
      .filter(b => b.core.id !== a.core.id && !b.social.partnerId)
      .map(b => {
        const ageDelta = Math.abs(ageOf(a) - ageOf(b));
        const hexDistance = (['openness','conscientiousness','extraversion','agreeableness','emotionality','honestyHumility'] as const)
          .reduce((sum, k) => sum + Math.abs(a.hexaco[k] - b.hexaco[k]), 0) / 6;
        return { cell: b, affinity: (1 - hexDistance) * (1 - Math.min(1, ageDelta / 15)) };
      })
      .sort((x, y) => y.affinity - x.affinity);
    if (candidates.length === 0 || candidates[0].affinity < 0.4) continue;
    const b = candidates[0].cell;
    a.social.partnerId = b.core.id;
    b.social.partnerId = a.core.id;
    a.narrative.lifeEvents.push({ time, event: `Partnered with ${b.core.name}`, source: 'kernel' });
    b.narrative.lifeEvents.push({ time, event: `Partnered with ${a.core.name}`, source: 'kernel' });
    events.push({ turn, time, type: 'relationship', description: `${a.core.name} and ${b.core.name} formed a partnership`, agentId: a.core.id });
  }

  // 3b. Condition recovery — non-fatal injuries and illness should heal
  // over time unless they cascade. Light conditions clear on a roll;
  // severe ones linger. This prevents the conditions array from
  // accumulating indefinitely and gives colonists a path back from a
  // bad crisis turn.
  for (const c of colonists) {
    if (!c.health.alive) continue;
    if (!Array.isArray(c.health.conditions) || c.health.conditions.length === 0) continue;
    c.health.conditions = c.health.conditions.filter((cond, i) => {
      const severe = /severe|chronic|cancer|permanent/i.test(cond);
      const recovered = roll(c.core.id, `recovery:${i}:${cond}`).chance(per(severe ? 0.05 : 0.35));
      if (recovered) {
        c.narrative.lifeEvents.push({ time, event: `Recovered from ${cond}`, source: 'kernel' });
      }
      return !recovered;
    });
  }

  // 3c. Births — partnered couples first, then fall back to pairing
  // unpartnered-but-eligible adults. Partnerships meaningfully raise
  // birth probability; random pairings are a sparse background rate.
  // Each step is a year, so a couple can have more than one child in a
  // long turn, up to three in all.
  const aliveAdults = colonists.filter(c => c.health.alive && ageOf(c) >= 20 && ageOf(c) <= 42);
  const partneredCouples: Array<[Agent, Agent]> = [];
  const seenPairs = new Set<string>();
  for (const a of aliveAdults) {
    if (a.social.childrenIds.length >= 3) continue;
    if (!a.social.partnerId) continue;
    if (seenPairs.has(a.core.id)) continue;
    const b = aliveAdults.find(x => x.core.id === a.social.partnerId && x.social.childrenIds.length < 3);
    if (!b) continue;
    seenPairs.add(a.core.id);
    seenPairs.add(b.core.id);
    partneredCouples.push([a, b]);
  }
  // A run that carries no food store (its scenario declares none) is not
  // short of food.
  const fedEnough = typeof metrics.foodMonthsReserve !== 'number' || metrics.foodMonthsReserve > 6;
  // The base rate rises with morale and drops to 0.02 when food is short
  // (yearlyBirthRate).
  const baseBirthRate = yearlyBirthRate(metrics.morale, fedEnough);
  // Partnered couples: 3x the base rate (stable relationships, higher
  // intentional birth decisions). Unpartnered pairs: 0.3x the base rate.
  const partneredBirthProb = per(baseBirthRate * 3);
  const solitaryBirthProb = per(baseBirthRate * 0.3);
  // Every id on the roster, so a child's id is never another person's
  // (each person's dice are keyed by their id).
  const takenIds = new Set(colonists.map(c => c.core.id));
  const tryBirth = (p1: Agent, p2: Agent) => {
    // deterministic shared block below; inlined so both paths reuse the
    // same child-creation logic without duplicating the heavy literal.
    const childName = `${turnRng.pick(['Nova', 'Kai', 'Sol', 'Tera', 'Eos', 'Zan', 'Lyra', 'Orion', 'Vega', 'Juno', 'Atlas', 'Iris', 'Clio', 'Pax', 'Io', 'Thea'])} ${p1.core.name.split(' ').pop()}`;
    let childId = `col-born-${time}-${turnRng.int(1000, 9999)}`;
    if (takenIds.has(childId)) {
      let n = 2;
      while (takenIds.has(`${childId}-${n}`)) n++;
      childId = `${childId}-${n}`;
    }
    takenIds.add(childId);
    const childHexaco: any = {};
    for (const trait of ['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'emotionality', 'honestyHumility'] as const) {
      childHexaco[trait] = Math.max(0.05, Math.min(0.95,
        (p1.hexaco[trait] + p2.hexaco[trait]) / 2 + turnRng.next() * 0.1 - 0.05
      ));
    }
    const child: Agent = {
      // A roster with no science department counts the child with a parent's.
      core: { id: childId, name: childName, birthTime: time, marsborn: true, department: colonists.some(c => c.core.department === 'science') ? 'science' : p1.core.department, role: 'Child' },
      health: { alive: true, boneDensityPct: 88, cumulativeRadiationMsv: 0, psychScore: 0.9, conditions: [] },
      career: { specialization: 'Undetermined', yearsExperience: 0, rank: 'junior', achievements: ['Born here'] },
      social: { childrenIds: [], friendIds: [], earthContacts: 0 },
      narrative: { lifeEvents: [{ time, event: `Born to ${p1.core.name} and ${p2.core.name}`, source: 'kernel' }], featured: false },
      hexaco: childHexaco,
      hexacoHistory: [{ turn, time, hexaco: { ...childHexaco } }],
      memory: { shortTerm: [], longTerm: [], stances: {}, relationships: {} },
    };
    p1.social.childrenIds.push(childId);
    p2.social.childrenIds.push(childId);
    p1.narrative.lifeEvents.push({ time, event: `Child born: ${childName}`, source: 'kernel' });
    p2.narrative.lifeEvents.push({ time, event: `Child born: ${childName}`, source: 'kernel' });
    colonists.push(child);
    events.push({ turn, time, type: 'birth', description: `${childName} born to ${p1.core.name} and ${p2.core.name}`, agentId: childId });
  };
  // First: partnered couples
  for (const [p1, p2] of partneredCouples) {
    if (roll(p1.core.id, 'birth').chance(partneredBirthProb)) tryBirth(p1, p2);
  }
  // Then: unpartnered potential-parent pairs at a much lower rate
  const unpartneredPool = aliveAdults.filter(c => c.social.childrenIds.length < 3 && !seenPairs.has(c.core.id));
  for (let i = 0; i < unpartneredPool.length - 1; i += 2) {
    if (roll(unpartneredPool[i].core.id, 'birth-unpartnered').chance(solitaryBirthProb)) {
      tryBirth(unpartneredPool[i], unpartneredPool[i + 1]);
    }
  }

  // 4. Career progression
  for (const c of colonists) {
    if (!c.health.alive) continue;
    const age = ageOf(c);

    // Children born in the run enter the workforce at 18, in a trade the
    // roster has; otherwise they stay in the department they were counted in.
    if (c.core.role === 'Child' && age >= 18) {
      const start = roll(c.core.id, 'career-start');
      const trade = start.pick(['medical', 'engineering', 'agriculture', 'science'] as const);
      if (colonists.some(other => other.core.department === trade)) c.core.department = trade;
      c.career.specialization = start.pick(['General', 'Support', 'Research']);
      c.core.role = `Junior ${c.career.specialization} Specialist`;
      c.career.rank = 'junior';
      c.narrative.lifeEvents.push({ time, event: `Began career in ${c.core.department}`, source: 'kernel' });
    }

    if (age < 18) continue;

    if (c.career.rank === 'junior' && c.career.yearsExperience >= 5 && roll(c.core.id, 'promotion-senior').chance(per(0.15))) {
      c.career.rank = 'senior';
      c.narrative.lifeEvents.push({ time, event: `Promoted to Senior ${c.career.specialization}`, source: 'kernel' });
      events.push({ turn, time, type: 'promotion', description: `${c.core.name} promoted to senior`, agentId: c.core.id });
    }
    // One promotion a step: a new senior waits for the next one.
    else if (c.career.rank === 'senior' && c.career.yearsExperience >= 12 && roll(c.core.id, 'promotion-lead').chance(per(0.08))) {
      c.career.rank = 'lead';
      c.narrative.lifeEvents.push({ time, event: `Promoted to Lead ${c.career.specialization}`, source: 'kernel' });
      events.push({ turn, time, type: 'promotion', description: `${c.core.name} promoted to lead`, agentId: c.core.id });
    }
  }

  // 5. Relationship-driven psych effects
  // Deaths cause grief in partners, children, and friends
  const deadThisStep = new Set(events.slice(eventsBefore).filter(e => e.type === 'death' && e.agentId).map(e => e.agentId!));
  for (const c of colonists) {
    if (!c.health.alive) continue;

    // Partner died this step: major psych hit
    if (c.social.partnerId && deadThisStep.has(c.social.partnerId)) {
      c.health.psychScore = Math.max(0, c.health.psychScore - 0.25);
      c.narrative.lifeEvents.push({ time, event: `Partner died. Grief.`, source: 'kernel' });
      c.social.partnerId = undefined;
    }

    // Friend died: moderate psych hit
    const friendIds = c.social.friendIds || [];
    const deadFriends = friendIds.filter(id => deadThisStep.has(id));
    if (deadFriends.length) {
      c.health.psychScore = Math.max(0, c.health.psychScore - 0.08 * deadFriends.length);
      c.social.friendIds = friendIds.filter(id => !deadThisStep.has(id));
    }

    // Parent of dead child: devastating
    const childIds = c.social.childrenIds || [];
    const deadChildren = childIds.filter(id => deadThisStep.has(id));
    if (deadChildren.length) {
      c.health.psychScore = Math.max(0, c.health.psychScore - 0.35);
      c.narrative.lifeEvents.push({ time, event: `Lost a child. Devastated.`, source: 'kernel' });
    }

    // The colony's mood reaches each person: morale above one half lifts
    // psych, below it wears psych down (MORALE_PULL_PER_YEAR).
    c.health.psychScore = Math.max(0, Math.min(1, c.health.psychScore + (metrics.morale - 0.5) * MORALE_PULL_PER_YEAR * years));

    // Having a partner provides a psych buffer
    if (c.social.partnerId) {
      c.health.psychScore = Math.min(1, c.health.psychScore + 0.02 * years);
    }

    // Earth contacts provide comfort but decay over time
    if (c.social.earthContacts > 0) {
      c.health.psychScore = Math.min(1, c.health.psychScore + 0.01 * years);
    }

    // Isolation penalty: no partner, no friends, no earth contacts
    if (!c.social.partnerId && (c.social.friendIds || []).length === 0 && c.social.earthContacts === 0) {
      c.health.psychScore = Math.max(0, c.health.psychScore - 0.04 * years);
    }
  }

  // 5b. Form new relationships (partnerships and friendships)
  const singles = colonists.filter(c => c.health.alive && !c.social.partnerId && ageOf(c) >= 20);
  for (let i = 0; i < singles.length - 1; i += 2) {
    if (roll(singles[i].core.id, 'pairing').chance(per(0.05))) {
      singles[i].social.partnerId = singles[i + 1].core.id;
      singles[i + 1].social.partnerId = singles[i].core.id;
      singles[i].narrative.lifeEvents.push({ time, event: `Partnered with ${singles[i + 1].core.name}`, source: 'kernel' });
      singles[i + 1].narrative.lifeEvents.push({ time, event: `Partnered with ${singles[i].core.name}`, source: 'kernel' });
      events.push({ turn, time, type: 'relationship', description: `${singles[i].core.name} and ${singles[i + 1].core.name} partnered`, agentId: singles[i].core.id });
    }
  }

  // 5c. Form friendships within departments
  const alive = colonists.filter(c => c.health.alive && (c.social.friendIds || []).length < 5);
  for (let i = 0; i < alive.length - 1; i++) {
    const a = alive[i], b = alive[i + 1];
    if (!a.social.friendIds) a.social.friendIds = [];
    if (!b.social.friendIds) b.social.friendIds = [];
    if (a.core.department === b.core.department && !a.social.friendIds.includes(b.core.id) && roll(a.core.id, `friend:${b.core.id}`).chance(per(0.08))) {
      a.social.friendIds.push(b.core.id);
      b.social.friendIds.push(a.core.id);
    }
  }

  // 8. Resource production, for the resources the run carries. Food
  // grows with the modules a scenario declares; without them it only
  // runs down.
  if (typeof metrics.foodMonthsReserve === 'number') {
    const modules = typeof metrics.infrastructureModules === 'number' ? metrics.infrastructureModules : 0;
    metrics.foodMonthsReserve = Math.max(0, metrics.foodMonthsReserve - (years * 0.5) + (modules * 0.3 * years));
  }
  if (typeof metrics.scienceOutput === 'number') metrics.scienceOutput += years;

  // 7. Update population count, which the next step's hook reads.
  metrics.population = colonists.filter(c => c.health.alive).length;

  return deadThisStep.size > 2 ? -0.04 * deadThisStep.size : 0;
}
