/**
 * The orders a leader runs on, as a leader's card shows them in full: the
 * orders the run records for the leader, else, for a leader who is one of
 * the run's scenario's own preset leaders (the same name, archetype and six
 * HEXACO scores), the orders the scenario gives that leader. A run recorded
 * before its opening roster carried orders records none, and a run of a
 * preset leader is given the preset's orders unless its launch wrote others.
 * Any other leader with no recorded orders has none to show. A card heads the
 * preset's orders with words that name the scenario as their source.
 *
 * The home page's digest (landing/replayDigest.ts) and Watch's leader card
 * read orders by this one rule, so a leader reads the same in both places.
 *
 * @module paracosm/dashboard/shared/leaderOrders
 */

/** The six HEXACO scores a preset leader is matched on. */
const HEXACO_KEYS = ['honestyHumility', 'emotionality', 'extraversion', 'agreeableness', 'conscientiousness', 'openness'] as const;

/** A leader as a run names it. */
export interface NamedLeader {
  name: string;
  archetype: string;
  hexaco?: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whether two HEXACO records hold the same six scores, each a number. */
function sameScores(a: unknown, b: unknown): boolean {
  if (!isRecord(a) || !isRecord(b)) return false;
  return HEXACO_KEYS.every(key => typeof a[key] === 'number' && a[key] === b[key]);
}

/** Orders as a card shows them: text with something in it, else ''. */
export function ordersText(value: unknown): string {
  return typeof value === 'string' && value.trim() !== '' ? value : '';
}

/**
 * The preset leaders a scenario holds, from every preset: `leaders`, or the
 * older `actors` some scenario records keep.
 */
export function presetLeadersOf(scenario: unknown): unknown[] {
  const presets = isRecord(scenario) && Array.isArray(scenario.presets) ? scenario.presets : [];
  return presets.flatMap(preset => {
    if (!isRecord(preset)) return [];
    const leaders = Array.isArray(preset.leaders) ? preset.leaders : Array.isArray(preset.actors) ? preset.actors : [];
    return leaders as unknown[];
  });
}

/**
 * The orders a scenario gives a leader who is one of its preset leaders: the
 * preset with the same name, archetype and six HEXACO scores. '' when no
 * preset is that leader, or the preset writes no orders.
 */
export function presetOrdersFor(leader: NamedLeader, presetLeaders: readonly unknown[]): string {
  const preset = presetLeaders.find(candidate => isRecord(candidate)
    && candidate.name === leader.name && candidate.archetype === leader.archetype && sameScores(candidate.hexaco, leader.hexaco));
  return isRecord(preset) ? ordersText(preset.instructions) : '';
}

/** Where a card's orders come from: the run's record, the scenario's preset leader, or nowhere. */
export type OrdersFrom = 'run' | 'scenario' | 'none';

/** The words a card heads a leader's orders with, which say where they come from. */
export const ORDERS_LABEL: Readonly<Record<Exclude<OrdersFrom, 'none'>, string>> = {
  run: 'Orders',
  scenario: 'The scenario\u2019s orders for this leader',
};

/**
 * A leader's orders and where they come from: those the run records, else the
 * preset's for a preset leader, else none. A card names the scenario as the
 * source of a preset's orders, so they never read as orders the run recorded.
 */
export function leaderOrders(recorded: unknown, leader: NamedLeader, presetLeaders: readonly unknown[]): { text: string; from: OrdersFrom } {
  const own = ordersText(recorded);
  if (own) return { text: own, from: 'run' };
  const preset = presetOrdersFor(leader, presetLeaders);
  return preset ? { text: preset, from: 'scenario' } : { text: '', from: 'none' };
}
