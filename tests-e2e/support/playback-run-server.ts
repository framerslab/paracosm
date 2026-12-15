/**
 * The dashboard server with one finished Mars Genesis pair run of six turns
 * stored as an example run every visitor may open (a pinned session), on a
 * port of its own, for the spec that plays a saved run on Watch as motion
 * (tests-e2e/specs/run-playback-motion.spec.ts).
 *
 * The server code is the real one, over HTTP. The run's stream is saved in
 * the session store (APP_DIR/data/sessions.db), so the Library lists it under
 * Example runs and its Watch key opens /sim?replay=<id>, which plays it
 * through the server's own /sessions/:id/replay.
 *
 * Between two turns each colony changes the way a run's colonies do, so each
 * turn has somewhere for its people to move and figures to count:
 *
 * - every fourth person moves to another department, so their place on the
 *   colony's map changes;
 * - one person dies (kept on the roster, marked not alive) and one child is
 *   born;
 * - each figure the verdict reads changes. Aria Chen's food reserve reads
 *   23.3 months at turn 2, the figure whose unit once broke inside its word
 *   in Watch's figure column.
 *
 * Each colony's engineering department forges one tool in turn 1, so Watch
 * shows its Evidence bar (the Forged Toolbox key) as for a real run.
 */
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMarsServer } from '../../src/server/server-app.js';
import { openSessionStore, type TimestampedEvent } from '../../src/server/stores/session.js';
import { createNoopRunHistoryStore } from '../../src/server/stores/run-history.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { ARIA, DEPARTMENTS, DIETRICH, SCENARIO } from './pair-run.js';
import { frame, sim, systemsSnapshot, tool, type CrewMember } from './run-frames.js';

/** Mars Genesis's own number of turns. */
const TURNS = 6;
/** The people each colony starts with. */
const CREW = 30;
const FIRST = ['Ada', 'Bo', 'Cy', 'Di', 'Ed', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo'];
const LAST = ['Okafor', 'Lind', 'Sato'];
const MOODS = ['hopeful', 'neutral', 'anxious', 'positive', 'defiant'];

const timeOf = (turn: number): number => 2035 + (turn - 1) * 8;

/** Each leader's figures at each turn, in the order of the turns. */
const FIGURES: Record<string, Array<Record<string, number>>> = {
  [ARIA.name]: [
    { morale: 0.82, foodMonthsReserve: 18.4, powerKw: 421.5, infrastructureModules: 3.4, scienceOutput: 6 },
    { morale: 0.86, foodMonthsReserve: 23.3, powerKw: 587.2, infrastructureModules: 4.15, scienceOutput: 11 },
    { morale: 0.79, foodMonthsReserve: 21.7, powerKw: 560.9, infrastructureModules: 4.6, scienceOutput: 17 },
    { morale: 0.91, foodMonthsReserve: 26.2, powerKw: 612.4, infrastructureModules: 5.05, scienceOutput: 24 },
    { morale: 0.88, foodMonthsReserve: 24.9, powerKw: 598.1, infrastructureModules: 5.3, scienceOutput: 33 },
    { morale: 0.93, foodMonthsReserve: 29.4, powerKw: 640.7, infrastructureModules: 5.69, scienceOutput: 41 },
  ],
  [DIETRICH.name]: [
    { morale: 0.84, foodMonthsReserve: 20.1, powerKw: 405.2, infrastructureModules: 4.1, scienceOutput: 5 },
    { morale: 0.83, foodMonthsReserve: 31.6, powerKw: 410.5, infrastructureModules: 6.2, scienceOutput: 12 },
    { morale: 0.87, foodMonthsReserve: 45.2, powerKw: 418.8, infrastructureModules: 8.35, scienceOutput: 20 },
    { morale: 0.9, foodMonthsReserve: 61.9, powerKw: 422.3, infrastructureModules: 10.1, scienceOutput: 29 },
    { morale: 0.92, foodMonthsReserve: 75.3, powerKw: 426.6, infrastructureModules: 11.6, scienceOutput: 38 },
    { morale: 0.95, foodMonthsReserve: 85.5, powerKw: 430.0, infrastructureModules: 13, scienceOutput: 47 },
  ],
};

/**
 * A colony's roster at `turn`: the starting people, of whom every fourth has
 * moved department once per turn since turn 1, one more has died each turn
 * since turn 1, and one child born each turn since turn 1.
 */
function rosterAt(leader: string, turn: number): CrewMember[] {
  const slug = leader.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const person = (id: string, name: string, index: number, department: string, alive: boolean, age: number): CrewMember => ({
    agentId: id,
    name,
    department,
    role: `${department} specialist`,
    rank: index % 5 === 0 ? 'lead' : 'senior',
    alive,
    marsborn: age < 18,
    psychScore: Math.round((0.55 + ((index * 7 + turn * 3) % 40) / 100) * 100) / 100,
    age,
    generation: age < 18 ? 1 : 0,
    childrenIds: [],
    featured: index < 2,
    mood: MOODS[(index + turn) % MOODS.length],
    shortTermMemory: [],
  });
  const crew: CrewMember[] = [];
  for (let i = 0; i < CREW; i++) {
    // Every fourth person (counted with the turn) changes department each turn.
    const moves = Array.from({ length: turn - 1 }, (_, k) => (i + k + 2) % 4 === 0 ? 1 : 0).reduce((sum: number, move) => sum + move, 0);
    const department = DEPARTMENTS[(i + 2 * moves) % DEPARTMENTS.length];
    // From turn 2, the last people of the roster die one a turn.
    const alive = i < CREW - (turn - 1);
    crew.push(person(`${slug}-crew-${i + 1}`, `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length) % LAST.length]}`, i,
      department, alive, 28 + ((i * 5 + leader.length) % 22) + (turn - 1) * 8));
  }
  for (let born = 2; born <= turn; born++) {
    crew.push(person(`${slug}-child-${born}`, `Nova ${LAST[born % LAST.length]} ${born}`, CREW + born,
      DEPARTMENTS[born % DEPARTMENTS.length], true, (turn - born) * 8));
  }
  return crew;
}

/** One leader's turn: its crisis, one department's report, the decision, the outcome and the turn's figures. */
function leaderTurn(leader: string, turn: number): string[] {
  const time = timeOf(turn);
  const at = { turn, time };
  const title = turn === 1 ? 'Landfall' : leader === ARIA.name ? `Dust Season ${turn}` : `Thaw Line ${turn}`;
  const roster = rosterAt(leader, turn);
  const metrics = { population: roster.filter(person => person.alive).length, ...FIGURES[leader][turn - 1] };
  const forged = turn === 1 ? [tool('landing_site_score', 'Scores a landing site by water, power and shelter.', 'engineering', 1, true, 0.82)] : [];
  return [
    sim(leader, 'turn_start', { ...at, title, crisis: 'Choose where to build.', category: 'environmental', births: turn > 1 ? 1 : 0, deaths: turn > 1 ? 1 : 0, metrics, emergent: false, turnSummary: '', totalEvents: 1, pacing: 'normal' }),
    sim(leader, 'event_start', { ...at, eventIndex: 0, totalEvents: 1, title, description: 'Choose where to build.', category: 'environmental', emergent: false, turnSummary: '', pacing: 'normal' }),
    sim(leader, 'specialist_start', { ...at, department: 'engineering', eventIndex: 0 }),
    sim(leader, 'specialist_done', { ...at, department: 'engineering', summary: `engineering report for turn ${turn}.`, eventIndex: 0, citations: 0, citationList: [], risks: [], forgedTools: forged, recommendedActions: [] }),
    sim(leader, 'decision_pending', { ...at, eventIndex: 0 }),
    sim(leader, 'decision_made', { ...at, decision: 'Build on the plains.', rationale: 'The plains are safer.', reasoning: 'The plains are safer.', selectedPolicies: [], eventIndex: 0 }),
    sim(leader, 'outcome', { ...at, outcome: 'conservative_success', category: 'environmental', emergent: false, systemDeltas: { morale: 0.02 }, eventIndex: 0 }),
    sim(leader, 'turn_done', { ...at, metrics, toolsForged: forged.length }),
    systemsSnapshot(leader, turn, time, roster, metrics.morale),
  ];
}

/** The whole run's stream: both leaders' six turns, then the verdict and the run's end. */
function playbackRunFrames(): string[] {
  const frames = [
    frame('active_scenario', { id: SCENARIO.id, name: SCENARIO.name, runKey: 'a-playback-pair-run', forkedFrom: null }),
    frame('status', { phase: 'starting', maxTurns: TURNS, customEvents: [] }),
    frame('status', { phase: 'parallel', actors: [ARIA, DIETRICH] }),
  ];
  for (let turn = 1; turn <= TURNS; turn++) frames.push(...leaderTurn(ARIA.name, turn), ...leaderTurn(DIETRICH.name, turn));
  frames.push(
    frame('verdict', {
      winner: 'B', winnerName: DIETRICH.name, headline: 'B Engineers Mars into Prosperity',
      summary: 'Engineer wins on survival and prosperity despite slight morale edge A',
    }),
    frame('complete', { timestamp: '2026-11-18T03:05:00.000Z' }),
  );
  return frames;
}

const appDir = mkdtempSync(join(tmpdir(), 'paracosm-e2e-playback-run-'));
const runsDir = join(appDir, 'runs');
process.env.PARACOSM_OUTPUT_DIR = runsDir;
mkdirSync(runsDir, { recursive: true });

const startTs = Date.parse('2026-11-18T02:55:00.000Z');
const events: TimestampedEvent[] = playbackRunFrames().map((sse, i) => ({ ts: startTs + i * 250, sse }));

const sessionStore = openSessionStore(join(appDir, 'data', 'sessions.db'));
const { id } = await sessionStore.saveSession(events, {
  scenarioId: marsScenario.id,
  scenarioName: marsScenario.labels.name,
  leaderA: ARIA.name,
  leaderB: DIETRICH.name,
  turnCount: TURNS,
}, { pinned: true });
await sessionStore.updateTitle(id, 'B Engineers Mars into Prosperity');

const server = createMarsServer({
  env: { ...process.env, APP_DIR: appDir, PARACOSM_OUTPUT_DIR: runsDir, PARACOSM_HOSTED_DEMO: '' },
  maxSimsPerDay: 0,
  runHistoryStore: createNoopRunHistoryStore(),
  sessionStore,
  getDigitalTwinWorld: async () => null,
});
server.listen(Number(process.env.PORT ?? 3501));
