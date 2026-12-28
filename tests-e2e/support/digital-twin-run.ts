/**
 * One Digital Twin run as the engine emits it: two turns of events in the
 * shape `runSimulation` hands its `onEvent` callback, each carrying the
 * cumulative `_cost` the engine stamps on it, and the artifact the run
 * returns. The stub server and the end-to-end spec share it, so what the
 * spec counts is what the server was handed.
 */

/** A subject id that makes the stub engine throw after its first event. */
export const TWIN_ENGINE_FAILS = 'twin-engine-fails';
/** A subject id that makes the stub engine take 150 ms between events, as a model-backed run takes seconds. */
export const TWIN_ENGINE_SLOW = 'twin-engine-slow';
export const TWIN_ENGINE_ERROR = 'stub engine failed';
/** A subject id that makes the stub engine report one reply that failed its schema, after the first turn. */
export const TWIN_ENGINE_FALLBACK = 'twin-engine-fallback';
/**
 * A subject id that makes the stub engine write {@link twinEventsBeforeHold}
 * and then wait, as the engine waits on a model call, until the run's stop
 * signal fires. It returns its artifact marked aborted then, as the engine
 * returns what it had.
 */
export const TWIN_ENGINE_HELD = 'twin-engine-held';

/**
 * Subject ids whose run with a change finishes and whose run with none does
 * not: the stub engine plays its first turn, then waits for the run's stop, or
 * throws {@link TWIN_ENGINE_ERROR}.
 */
export const TWIN_BASELINE_HELD = 'twin-baseline-held';
export const TWIN_BASELINE_FAILS = 'twin-baseline-fails';

/**
 * A subject id whose run the model provider ends in its second turn, its
 * credits spent: the stub engine then writes what the engine writes of the
 * turns it skips (twinEventsCut) and returns what it had.
 */
export const TWIN_ENGINE_CUT = 'twin-engine-cut';

/** A subject id that makes the stub engine hold a world of {@link TWIN_PEOPLE} people, as a lab's is, where the patient's holds one. */
export const TWIN_ENGINE_PEOPLED = 'twin-engine-peopled';
export const TWIN_PEOPLE = 24;

export interface TwinEvent {
  type: string;
  leader: string;
  data: Record<string, unknown>;
}

/** The leader a twin runs under when its request names none, as the server holds it. */
const DECIDER = 'Cautious Methodical Evaluator';

const rounded = (value: number): number => Number(value.toFixed(3));

/** The patient's measures at the end of a turn, with the change or without it; at turn 0, what both runs open on (scenarios/t2d-glp1-protocol.json). */
export function twinMetrics(turn: number, changed = true): Record<string, number> {
  if (!changed) {
    return {
      hba1c: rounded(7.8 + turn / 10),
      weight: 178 + turn,
      bmi: rounded(31 + turn / 5),
      exerciseAdherence: 0.05,
      qualityOfLife: rounded(0.55 - 0.01 * turn),
      mortalityRisk: rounded(0.18 + 0.01 * turn),
      population: 1,
      morale: 0.8,
    };
  }
  return {
    hba1c: rounded(7.8 - turn / 10),
    weight: 178 - 3 * turn,
    bmi: rounded(31 - turn / 2),
    exerciseAdherence: rounded(0.05 + 0.08 * turn),
    qualityOfLife: rounded(0.55 + 0.03 * turn),
    mortalityRisk: rounded(0.18 - 0.01 * turn),
    population: 1,
    morale: 0.8,
  };
}

/** The time a turn stands at: the twin's own world counts in weeks, two a turn from week 1. */
const twinTime = (turn: number): number => 2 * turn - 1;

/** What is decided in a turn: a choice of its own, so a page that shows it under another turn, or under the other run, is seen to. */
export const twinDecision = (turn: number, changed = true): { decision: string; rationale: string } => (!changed
  ? { decision: `Keep the usual care, step ${turn}.`, rationale: `Nothing was changed by turn ${turn}.` }
  : turn === 1
    ? { decision: 'Hold the dose.', rationale: 'Labs are improving.' }
    : { decision: `Raise the dose, step ${turn}.`, rationale: `The labs of turn ${turn} allow it.` });

/** The people of a world that holds more than one, as its turn's snapshot lists them. */
function peopleAt(turn: number): Array<Record<string, unknown>> {
  const departments = ['research', 'safety', 'product'];
  return Array.from({ length: TWIN_PEOPLE }, (_, index) => ({
    agentId: `person-${index + 1}`, name: `Person ${index + 1}`, department: departments[index % departments.length],
    role: 'Researcher', rank: index < departments.length ? 'lead' : 'junior', alive: true, marsborn: false,
    psychScore: 0.6 + (index % 4) / 20 + turn / 50, age: 30 + index, generation: 0, childrenIds: [],
    featured: index < departments.length, mood: index % 2 ? 'calm' : 'hopeful', shortTermMemory: [],
  }));
}

export function twinEvents(leader: string, turns = 2, peopled = false, changed = true): TwinEvent[] {
  let calls = 0;
  const event = (type: string, data: Record<string, unknown>): TwinEvent => {
    calls += 1;
    return { type, leader, data: { ...data, _cost: { totalTokens: calls * 100, totalCostUSD: calls / 1000, llmCalls: calls } } };
  };
  const events: TwinEvent[] = [];
  for (let turn = 1; turn <= turns; turn += 1) {
    const at = { turn, time: twinTime(turn) };
    const people = peopled ? { population: TWIN_PEOPLE } : {};
    const metrics = { ...twinMetrics(turn, changed), ...people };
    events.push(
      event('turn_start', { ...at, title: `Week ${turn * 4} labs`, crisis: 'Follow-up labs are in.', births: 0, deaths: 0, metrics: { ...twinMetrics(turn - 1, changed), ...people } }),
      event('event_start', { ...at, eventIndex: 0, totalEvents: 1, title: `Week ${turn * 4} labs`, description: 'Follow-up labs are in.', category: 'clinical' }),
      event('specialist_start', { ...at, department: 'endocrinology', eventIndex: 0 }),
      event('specialist_done', {
        ...at, department: 'endocrinology', eventIndex: 0, summary: `Turn ${turn}: HbA1c is ${changed ? 'falling' : 'rising'}.`,
        citations: 1, citationList: [], risks: [], recommendedActions: [],
        forgedTools: [{ name: 'dose_titration_model', approved: true }],
      }),
      event('decision_pending', { ...at, eventIndex: 0 }),
      event('decision_made', { ...at, eventIndex: 0, ...twinDecision(turn, changed), reasoning: '', selectedPolicies: [] }),
      event('outcome', { ...at, eventIndex: 0, outcome: 'conservative_success', category: 'clinical', emergent: false, systemDeltas: {} }),
      event('turn_done', { ...at, metrics, statuses: {}, environment: {}, toolsForged: 1, totalEvents: 1 }),
      event('systems_snapshot', {
        ...at, agents: peopled ? peopleAt(turn) : [], population: peopled ? TWIN_PEOPLE : 1, morale: 0.8, births: 0, deaths: 0,
      }),
    );
  }
  return events;
}

/** What the held engine writes before it waits: the first turn whole, then the second turn's opening and its event. */
export function twinEventsBeforeHold(leader: string, turns = 2): TwinEvent[] {
  const events = twinEvents(leader, turns);
  const secondTurn = events.findIndex(event => event.type === 'turn_start' && event.data.turn === 2);
  return secondTurn < 0 ? events : events.slice(0, secondTurn + 2);
}

/**
 * What the engine writes of a run its model provider ends in the second turn:
 * two turns as any run's, then, for each turn left, the `turn_done` alone that
 * says it was skipped.
 */
export function twinEventsCut(leader: string, turns = 3): TwinEvent[] {
  const skipped = Array.from({ length: Math.max(0, turns - 2) }, (_, index): TwinEvent => ({
    type: 'turn_done', leader,
    data: {
      turn: index + 3, time: twinTime(index + 3), metrics: twinMetrics(2), statuses: {}, environment: {}, toolsForged: 1,
      aborted: true, providerError: { kind: 'quota', provider: 'openai', message: 'The provider said no.' },
    },
  }));
  return [...twinEvents(leader, 2), ...skipped];
}

/** The lines a page's log holds for twinEvents: every event but decision_made, which the page folds into the outcome. */
export const twinRows = (events: TwinEvent[]): number => events.filter(e => e.type !== 'decision_made').length;

/** The leader a run was decided by: by name alone, or whole, as the engine records it with the scores it started on. */
type Decider = string | { name: string; hexaco?: unknown };

/** The record of a run: with the change, or, for no intervention, of the same subject with none. */
export function twinArtifact(subject: unknown, intervention: unknown, turns = 2, decider: Decider = DECIDER): Record<string, unknown> {
  const each = Array.from({ length: turns }, (_, index) => index + 1);
  const changed = intervention !== undefined && intervention !== null;
  const leader = typeof decider === 'string' ? decider : decider.name;
  return {
    metadata: { runId: 'twin-stub-run', scenario: { id: 't2d-glp1-protocol', name: 'T2D + GLP-1 Care' }, mode: 'turn-loop', startedAt: '2026-11-02T00:00:00.000Z', seed: 11 },
    subject,
    intervention,
    finalState: { metrics: twinMetrics(turns, changed) },
    trajectory: {
      timeUnit: { singular: 'week', plural: 'weeks' },
      timepoints: each.map(turn => ({ time: twinTime(turn), label: `Week ${twinTime(turn)}`, worldSnapshot: { metrics: twinMetrics(turn, changed) } })),
    },
    decisions: each.map(turn => ({ time: twinTime(turn), actor: leader, choice: twinDecision(turn, changed).decision, rationale: twinDecision(turn, changed).rationale, outcome: 'conservative_success' })),
    cost: { totalUSD: 0.018, llmCalls: 18 },
    fingerprint: { summary: 'cautious' },
    scenarioExtensions: { paracosmInternal: { leader: typeof decider === 'string' ? { name: leader } : { ...decider, hexacoBaseline: decider.hexaco } } },
  };
}
