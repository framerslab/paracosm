/**
 * The dashboard server with a Library to read, on a port of its own, in one
 * of three states (LIBRARY_FIXTURE):
 *
 * - `runs`: a visitor with runs. Sixteen runs in the run history, newest
 *   first from 8 Dec 2026 09:14 (UTC, which is the local time of a browser
 *   in London in December): two Mars Genesis pair runs, a Lunar Outpost run
 *   of 12 leaders, a Mars Genesis pair stopped at turn 3, a Deep Ocean
 *   Station pair, a Corporate Quarter pair, a Mars Genesis run of 40
 *   leaders, a Lunar Outpost pair, then eight Mars Genesis pairs of 6 turns,
 *   one of them failed at turn 1. Their costs add up to $13.54 and their run
 *   times to 1 h 45 min; the six of 2 to 8 December cost $4.22 and ran
 *   39 min. A pinned example run is stored too, and is not listed: the
 *   visitor has runs of their own.
 * - `examples`: a first visit. No run in the run history, and one example
 *   run: the six-turn Mars Genesis pair run (tests-e2e/support/six-turn-run.ts)
 *   saved by an admin (pinned), its verdict naming Dietrich Voss, its cost
 *   $0.35.
 * - `empty`: a first visit on a server that stores no example run.
 * - `two-examples`: a first visit with two example runs: the one of
 *   `examples` and the same run saved again two days later, so a first
 *   visit can set two examples side by side.
 * - `delete`: the sixteen runs of `runs` and the example, with a file for
 *   each of the 12 leaders of the Lunar Outpost run and a saved replay of
 *   it, in the folder libraryDeleteDir names, for the spec that deletes runs.
 * - `many`: 1,248 Mars Genesis pair runs, one an hour back from
 *   8 Dec 2026 09:00 UTC, 52 pages of 24.
 *
 * The server code is the real one, over HTTP, in local mode, where every
 * visitor reads every run.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { libraryDeleteDir } from './library-delete-dir.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMarsServer } from '../../src/server/server-app.js';
import { openSessionStore, type TimestampedEvent } from '../../src/server/stores/session.js';
import { createSqliteRunHistoryStore } from '../../src/server/stores/sqlite-run-history.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import type { RunRecord } from '../../src/server/services/run-record.js';
import { ARIA, DIETRICH } from './pair-run.js';
import { frame } from './run-frames.js';
import { sixTurnPairRunFrames } from './six-turn-run.js';

const fixture = process.env.LIBRARY_FIXTURE ?? 'runs';
// A delete fixture keeps its folder where its spec can look, named by its
// port (libraryDeleteDir), and starts it empty.
const appDir = fixture === 'delete'
  ? libraryDeleteDir(Number(process.env.PORT ?? 3496))
  : mkdtempSync(join(tmpdir(), `paracosm-e2e-library-${fixture}-`));
if (fixture === 'delete') rmSync(appDir, { recursive: true, force: true });
mkdirSync(appDir, { recursive: true });
const runsDir = join(appDir, 'runs');
process.env.PARACOSM_OUTPUT_DIR = runsDir;
mkdirSync(runsDir, { recursive: true });

const sessionStore = openSessionStore(join(appDir, 'data', 'sessions.db'));
const runHistoryStore = createSqliteRunHistoryStore({ dbPath: join(appDir, 'runs.db') });

if (fixture !== 'empty') {
  // The example: a six-turn Mars Genesis pair run an admin saved.
  const startTs = Date.parse('2026-11-18T18:10:00.000Z');
  const frames = [
    ...sixTurnPairRunFrames().slice(0, -1),
    frame('verdict', {
      winner: 'B', winnerName: DIETRICH.name, headline: 'B Engineers Mars into Prosperity',
      summary: 'Engineer wins on survival and prosperity despite slight morale edge A',
    }),
    ...sixTurnPairRunFrames().slice(-1),
  ];
  const events: TimestampedEvent[] = frames.map((sse, i) => ({ ts: startTs + i * 250, sse }));
  const { id } = await sessionStore.saveSession(events, {
    scenarioId: marsScenario.id,
    scenarioName: marsScenario.labels.name,
    leaderA: ARIA.name,
    leaderB: DIETRICH.name,
    turnCount: 6,
    totalCostUSD: 0.3455,
  }, { pinned: true });
  await sessionStore.updateTitle(id, 'B Engineers Mars into Prosperity');
  if (fixture === 'two-examples') {
    const later = events.map(event => ({ ts: event.ts + 2 * 86_400_000, sse: event.sse }));
    const second = await sessionStore.saveSession(later, {
      scenarioId: marsScenario.id,
      scenarioName: marsScenario.labels.name,
      leaderA: ARIA.name,
      leaderB: DIETRICH.name,
      turnCount: 6,
      totalCostUSD: 0.3455,
    }, { pinned: true });
    await sessionStore.updateTitle(second.id, 'Mars Genesis, saved again');
  }
}

/** One run of the fixture: its day, scenario, leaders, turns, cost and how it ended. */
interface FixtureRun {
  at: string;
  scenarioId: string;
  leaders: string[] | number;
  turns: number;
  cost: number;
  winner?: string;
  endState?: RunRecord['endState'];
  trajectory?: number[];
  /** The run's time in seconds: its longest leader's. */
  seconds: number;
}

const PAIR = [ARIA.name, DIETRICH.name];
const line = (turns: number) => Array.from({ length: Math.min(turns, 8) }, (_, i) => Number((0.42 + i * 0.027).toFixed(2)));
const RUNS: FixtureRun[] = [
  { at: '2026-12-08T09:14:00.000Z', scenarioId: 'mars-genesis', leaders: PAIR, turns: 6, cost: 0.34, winner: DIETRICH.name, seconds: 390, trajectory: line(6) },
  { at: '2026-12-07T21:40:00.000Z', scenarioId: 'mars-genesis', leaders: PAIR, turns: 6, cost: 0.31, winner: ARIA.name, seconds: 390, trajectory: line(6) },
  { at: '2026-12-06T16:02:00.000Z', scenarioId: 'lunar-outpost', leaders: 12, turns: 8, cost: 2.48, winner: 'Sarah Lindgren', seconds: 390, trajectory: line(8) },
  { at: '2026-12-05T11:27:00.000Z', scenarioId: 'mars-genesis', leaders: PAIR, turns: 3, cost: 0.09, endState: 'stopped', seconds: 390, trajectory: [0.42, 0.4, 0.37] },
  { at: '2026-12-04T19:55:00.000Z', scenarioId: 'deep-ocean-station', leaders: ['Ingrid Halvorsen', 'Takeshi Morimoto'], turns: 8, cost: 0.42, winner: 'Takeshi Morimoto', seconds: 390, trajectory: line(8) },
  { at: '2026-12-02T10:08:00.000Z', scenarioId: 'corporate-quarter', leaders: ['Priya Kapoor', 'Marcus Reinhardt'], turns: 12, cost: 0.58, winner: 'Priya Kapoor', seconds: 390, trajectory: line(12) },
  { at: '2026-11-30T14:31:00.000Z', scenarioId: 'mars-genesis', leaders: 40, turns: 6, cost: 6.2, winner: DIETRICH.name, seconds: 396, trajectory: line(6) },
  { at: '2026-11-28T08:47:00.000Z', scenarioId: 'lunar-outpost', leaders: ['Sarah Lindgren', 'Raj Patel'], turns: 8, cost: 0.41, winner: 'Raj Patel', seconds: 396, trajectory: line(8) },
  ...[0.3, 0.33, 0.44, 0.02, 0.61, 0.32, 0.4, 0.29].map((cost, i): FixtureRun => ({
    at: new Date(Date.parse('2026-11-27T12:00:00.000Z') - i * 86_400_000).toISOString(),
    scenarioId: 'mars-genesis', leaders: PAIR, cost, seconds: 396,
    ...(cost === 0.02 ? { turns: 0, endState: 'failed' as const, trajectory: [] } : { turns: 6, winner: i % 2 ? ARIA.name : DIETRICH.name, trajectory: line(6) }),
  })),
];

if (fixture === 'runs' || fixture === 'delete') {
  for (const [index, run] of RUNS.entries()) {
    const names = typeof run.leaders === 'number'
      ? Array.from({ length: run.leaders }, (_, i) => (i === 0 && run.winner ? run.winner : `Leader ${i + 1}`))
      : run.leaders;
    const key = `fixture-run-${index + 1}`;
    for (const [place, name] of names.entries()) {
      const runId = names.length === 1 ? key : `${key}-leader-${place + 1}`;
      // The delete fixture's run of 12 leaders has a file a leader in the runs folder.
      let artifactPath: string | undefined;
      if (fixture === 'delete' && index === 2) {
        artifactPath = join(runsDir, `v3-${runId}.json`);
        writeFileSync(artifactPath, JSON.stringify({ metadata: { runId, scenario: { id: run.scenarioId, name: 'Lunar Outpost' }, mode: 'turn-loop' } }));
      }
      await runHistoryStore.insertRun({
        runId,
        artifactPath,
        createdAt: new Date(Date.parse(run.at) + place * 1000).toISOString(),
        scenarioId: run.scenarioId,
        scenarioVersion: '0.9.0',
        actorConfigHash: `leaders:${key}-${place}`,
        economicsProfile: 'balanced',
        sourceMode: 'local_demo',
        createdBy: 'anonymous',
        mode: 'turn-loop',
        actorName: name,
        bundleId: names.length >= 2 ? key : undefined,
        runKey: `launch-${key}`,
        costUSD: Number((run.cost / names.length).toFixed(6)),
        durationMs: run.seconds * 1000,
        turns: run.turns,
        endState: run.endState ?? 'completed',
        winner: run.winner,
        summaryTrajectory: run.trajectory && run.trajectory.length > 0 ? run.trajectory : undefined,
      });
    }
  }
}

if (fixture === 'many') {
  // 1,248 Mars Genesis pair runs, one an hour back from 8 Dec 2026 09:00
  // UTC, 52 pages of 24: run n (from 1, newest) costs $0.88.
  for (let n = 1; n <= 1248; n++) {
    const at = Date.parse('2026-12-08T09:00:00.000Z') - (n - 1) * 3_600_000;
    for (const [place, name] of [ARIA.name, DIETRICH.name].entries()) {
      await runHistoryStore.insertRun({
        runId: `many-${n}-leader-${place + 1}`,
        createdAt: new Date(at + place * 1000).toISOString(),
        scenarioId: 'mars-genesis',
        scenarioVersion: '0.9.0',
        actorConfigHash: `leaders:many-${n}-${place}`,
        economicsProfile: 'balanced',
        sourceMode: 'local_demo',
        createdBy: 'anonymous',
        mode: 'turn-loop',
        actorName: name,
        bundleId: `many-${n}`,
        runKey: `launch-many-${n}`,
        costUSD: 0.44,
        durationMs: 300_000,
        turns: 6,
        endState: 'completed',
        winner: n % 2 ? DIETRICH.name : ARIA.name,
      });
    }
  }
}

if (fixture === 'delete') {
  // The run of 12 leaders keeps a saved replay under its launch key, which
  // its records link, as a save links them once it commits.
  const replay = await sessionStore.saveSession([{ ts: Date.parse('2026-12-06T16:10:00.000Z'), sse: 'event: complete\ndata: {}\n\n' }],
    { scenarioId: 'lunar-outpost', scenarioName: 'Lunar Outpost', turnCount: 8 }, { runKey: 'launch-fixture-run-3' });
  await runHistoryStore.linkSessionId?.(Array.from({ length: 12 }, (_, i) => `fixture-run-3-leader-${i + 1}`), replay.id);
}

const server = createMarsServer({
  env: { ...process.env, APP_DIR: appDir, PARACOSM_OUTPUT_DIR: runsDir, PARACOSM_HOSTED_DEMO: '' },
  maxSimsPerDay: 0,
  runHistoryStore,
  sessionStore,
  getDigitalTwinWorld: async () => null,
});
server.listen(Number(process.env.PORT ?? 3492));
