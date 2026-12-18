/** Names the run view's fixture server and its spec share (run-view-server.ts). Importing this file starts nothing. */

/** The label each stored run is saved under, which GET /sessions answers as its scenario name. */
export const RUN_LABELS = {
  example: 'Mars Genesis',
  rejected: 'Mars Genesis · a rejected tool',
  leaders24: 'Mars Genesis · 24 leaders',
  leaders300: 'Mars Genesis · 300 leaders',
  single: 'Mars Genesis · one leader',
  ordersAndModels: 'Mars Genesis · leaders with their own orders and trait models',
  noOrders: 'Mars Genesis · a leader with no orders',
} as const;

/**
 * The opening roster of the run of leaders with their own orders and trait
 * models, as a run's first frame carries them: the first leader with orders
 * and no recorded scores, the second on the ai-agent trait model with orders
 * long enough that its card scrolls.
 */
export const ORDERS_FIRST = 'You are Aria Chen, "The Visionary." Try the dust-sealed habitat on one module first, and tell the colony what the trial could teach before it spends the reserve.';
export const ORDERS_SECOND = Array.from({ length: 14 }, (_, i) => `Order ${i + 1}: verify the water loop's perchlorate readings against two independent sensors before any ration change, and report the gap in plain numbers.`).join('\n');
export const AI_AGENT_TRAITS = {
  exploration: 0.35, 'verification-rigor': 0.92, deference: 0.7, 'risk-tolerance': 0.2, transparency: 0.85, 'instruction-following': 0.6,
} as const;
/** The first leader's openness in the run of a leader with no orders: not the scenario's preset leader, so no orders stand for it. */
export const NOT_PRESET_OPENNESS = 0.9;

/** The tool the judge turns down in the second run, and the reason its record holds. */
export const REJECTED_TOOL = 'perchlorate_response_priority';
export const REJECTED_REASON = 'The tool fails correctness: it returns a priority above 100 when the water reserve reads zero, which its own output schema does not allow.';
