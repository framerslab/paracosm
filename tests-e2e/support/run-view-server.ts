/**
 * The dashboard server with the example run stored as a session, for the spec
 * of Watch's fields, trace and cards (tests-e2e/specs/watch-trace-and-cards.spec.ts).
 *
 * The run is the hosted demo's own example (session 694fff92, Mars Genesis,
 * Aria Chen against Dietrich Voss, six turns, 21 forged tools), its public
 * replay stream kept in tests-e2e/fixtures/example-run.jsonl.gz: one
 * `[event, data]` pair a line, in the order the run recorded them, without
 * its cost counters and its two result artifacts.
 *
 * Three more runs are made from it, so every state the spec reads stands on
 * recorded words and people:
 *
 * - a run with a rejected tool: the judge turned down the second leader's
 *   first forge of turn 2, with its reason;
 * - a run of 24 leaders over three turns and one of 300 over two: the two
 *   recorded colonies in turn, under each leader's own name, with a morale of
 *   its own so a sort has an order;
 * - a run of one leader over three turns, as a fork is: the first leader's
 *   colony alone;
 * - the example run with each leader's orders on its opening roster, as a
 *   run's first frame carries them: the first leader with orders of its own
 *   and no scores, the second on the ai-agent trait model with long orders;
 * - the example run whose first leader is not the scenario's preset leader
 *   (one score differs) and has no orders recorded.
 *
 * Each run is saved under its label as the scenario name, so a test finds its
 * id in the server's own GET /sessions; /sim?replay=<id> plays it.
 */
import { readFileSync } from 'node:fs';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createMarsServer } from '../../src/server/server-app.js';
import { openSessionStore, type TimestampedEvent } from '../../src/server/stores/session.js';
import { createNoopRunHistoryStore } from '../../src/server/stores/run-history.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { AI_AGENT_TRAITS, NOT_PRESET_OPENNESS, ORDERS_FIRST, ORDERS_SECOND, REJECTED_REASON, REJECTED_TOOL, RUN_LABELS } from './run-view.js';
import { frame } from './run-frames.js';

type Frame = [event: string, data: Record<string, unknown>];
interface SimFrame { type: string; leader: string; data: Record<string, unknown> }

const recorded = gunzipSync(readFileSync(new URL('../fixtures/example-run.jsonl.gz', import.meta.url)))
  .toString('utf8').trim().split('\n').map(line => JSON.parse(line) as Frame);
const LEADERS = ['Aria Chen', 'Dietrich Voss'] as const;

const simOf = ([event, data]: Frame): SimFrame | null => event === 'sim' ? data as unknown as SimFrame : null;

/** The example run with the second leader's first forge of turn 2 turned down by the judge. */
function withRejectedTool(): Frame[] {
  return recorded.map(entry => {
    const sim = simOf(entry);
    if (!sim || sim.leader !== LEADERS[1] || sim.data.turn !== 2) return entry;
    if (sim.type === 'forge_attempt' && sim.data.name === REJECTED_TOOL) {
      return ['sim', { ...sim, data: { ...sim.data, approved: false, confidence: 0.41, errorReason: REJECTED_REASON } }];
    }
    if (sim.type === 'specialist_done' && Array.isArray(sim.data.forgedTools)) {
      const forgedTools = (sim.data.forgedTools as Array<Record<string, unknown>>).map(tool => tool.name === REJECTED_TOOL
        ? { ...tool, approved: false, confidence: 0.41, errorReason: REJECTED_REASON } : tool);
      return ['sim', { ...sim, data: { ...sim.data, forgedTools } }];
    }
    return entry;
  });
}

/** The example run with its opening roster's leaders recast: the rest of the run as recorded. */
function withRoster(recast: (actor: Record<string, unknown>, index: number) => Record<string, unknown>): Frame[] {
  return recorded.map(([event, data]): Frame => event === 'status' && data.phase === 'parallel'
    ? [event, { ...data, actors: (data.actors as Array<Record<string, unknown>>).map(recast) }]
    : [event, data]);
}

/** Leaders with their own orders and trait models: the first with orders and no scores, the second on the ai-agent model. */
const ordersAndModels = () => withRoster((actor, index) => {
  if (index === 0) return { ...actor, hexaco: {}, instructions: ORDERS_FIRST };
  // A leader on another trait model records its profile and no HEXACO scores.
  const onModel = { ...actor, archetype: 'The Verifier', traitProfile: { modelId: 'ai-agent', traits: { ...AI_AGENT_TRAITS } }, instructions: ORDERS_SECOND };
  delete onModel.hexaco;
  return onModel;
});

/** The first leader is not the scenario's preset leader (one score differs) and the run records no orders for it. */
const noOrders = () => withRoster((actor, index) => index === 0
  ? { ...actor, hexaco: { ...(actor.hexaco as Record<string, number>), openness: NOT_PRESET_OPENNESS } }
  : actor);

const KEPT = new Set(['turn_start', 'event_start', 'forge_attempt', 'specialist_done', 'decision_made', 'outcome', 'turn_done', 'systems_snapshot', 'agent_reactions']);

/** A run of `size` leaders over the recording's first `turns` turns, each leader living one of its two colonies. */
function cohort(size: number, turns: number): Frame[] {
  const names = Array.from({ length: size }, (_, i) => LEADERS[i] ?? `Leader ${i + 1}`);
  const status = recorded.find(([event, data]) => event === 'status' && data.phase === 'parallel')!;
  const actors = (status[1].actors as Array<Record<string, unknown>>);
  const large = size > 100;
  const frames: Frame[] = [
    ['active_scenario', { id: marsScenario.id, name: marsScenario.labels.name, runKey: `a-run-view-run-of-${size}`, forkedFrom: null }],
    ['status', { phase: 'starting', maxTurns: turns, customEvents: [] }],
    ['status', { phase: 'parallel', actors: names.map((name, i) => ({ ...actors[i % 2], name })) }],
  ];
  for (const entry of recorded) {
    const sim = simOf(entry);
    if (!sim || !KEPT.has(sim.type) || large && sim.type === 'agent_reactions') continue;
    const turn = Number(sim.data.turn);
    if (!(turn >= 1 && turn <= turns)) continue;
    const colony = LEADERS.indexOf(sim.leader as typeof LEADERS[number]);
    for (let i = colony; i < size; i += 2) {
      const steadier = 1 - (i % 11) * 0.02;
      const data = { ...sim.data };
      if (sim.type === 'systems_snapshot') {
        data.morale = Number(data.morale) * steadier;
        if (large) data.agents = (data.agents as Array<Record<string, unknown>>).map(person => ({ ...person, shortTermMemory: [] }));
      }
      if (sim.type === 'turn_done') {
        const metrics = data.metrics as Record<string, number>;
        data.metrics = { ...metrics, morale: metrics.morale * steadier };
      }
      if (large) delete data.forgedTools;
      frames.push(['sim', { type: sim.type, leader: names[i], data }]);
    }
  }
  frames.push(['complete', { timestamp: '2026-11-18T18:14:23.123Z' }]);
  return frames;
}

const appDir = mkdtempSync(join(tmpdir(), 'paracosm-e2e-run-view-'));
const runsDir = join(appDir, 'runs');
process.env.PARACOSM_OUTPUT_DIR = runsDir;
mkdirSync(runsDir, { recursive: true });

const sessionStore = openSessionStore(join(appDir, 'data', 'sessions.db'));
const startTs = Date.parse('2026-11-18T18:10:00.000Z');
for (const [label, frames, turnCount] of [
  [RUN_LABELS.example, recorded, 6],
  [RUN_LABELS.rejected, withRejectedTool(), 6],
  [RUN_LABELS.leaders24, cohort(24, 3), 3],
  [RUN_LABELS.leaders300, cohort(300, 2), 2],
  [RUN_LABELS.single, cohort(1, 3), 3],
  [RUN_LABELS.ordersAndModels, ordersAndModels(), 6],
  [RUN_LABELS.noOrders, noOrders(), 6],
] as const) {
  const events: TimestampedEvent[] = frames.map(([event, data], i) => ({ ts: startTs + i * 250, sse: frame(event, data) }));
  const { id } = await sessionStore.saveSession(events, {
    scenarioId: marsScenario.id,
    scenarioName: label,
    leaderA: LEADERS[0],
    ...(label === RUN_LABELS.single ? {} : { leaderB: LEADERS[1] }),
    turnCount,
  }, { pinned: true });
  await sessionStore.updateTitle(id, label);
}

const server = createMarsServer({
  env: { ...process.env, APP_DIR: appDir, PARACOSM_OUTPUT_DIR: runsDir, PARACOSM_HOSTED_DEMO: '' },
  maxSimsPerDay: 0,
  runHistoryStore: createNoopRunHistoryStore(),
  sessionStore,
  getDigitalTwinWorld: async () => null,
});
server.listen(Number(process.env.PORT ?? 3507));
