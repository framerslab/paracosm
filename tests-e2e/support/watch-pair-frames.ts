import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RunArtifact } from '../../src/engine/schema/index.js';
import { crewOf, framesToSimEvents, leaderTurn, systemsSnapshot } from './run-frames.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { SimulationKernel } from '../../src/engine/core/kernel.js';

export const watchPhases = ['crisis', 'departments', 'decisions', 'decisions-hold-second-colony', 'result-first', 'result-second', 'result-forkable', 'verdict', 'verdict-failed', 'verdict-skipped', 'fork-complete', 'usage', 'provider-error'] as const;
export type WatchPhase = typeof watchPhases[number];

/** The medical draft needs hooks to enter the catalog. Scripted runs supply every turn. */
export function installWatchMedicalScenario(directory: string): void {
  const filename = 't2d-glp1-protocol.json';
  const draft = JSON.parse(readFileSync(new URL('../../scenarios/t2d-glp1-protocol.json', import.meta.url), 'utf8'));
  writeFileSync(join(directory, filename), JSON.stringify({
    ...draft,
    dataDrivenHooks: {
      directorInstructions: '', departments: {}, postureRules: [], fingerprintAxes: [], politics: {}, reactionTemplate: '',
    },
  }));
}

export function installWatchFigureScenarios(directory: string): void {
  const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
  const mars = read('../../scenarios/mars.json');
  // The saved result of a seed compile supplies the real world fields and format choices.
  const scenario = read('../../tests/fixtures/compiler/persisted/compiled/saltmere-delta-council.json');
  writeFileSync(join(directory, 'watch-compiled-figures.json'), JSON.stringify({
    ...scenario,
    id: 'watch-compiled-figures',
    presets: mars.presets,
    dataDrivenHooks: {
      directorInstructions: '', departments: {}, postureRules: [], fingerprintAxes: [], politics: {}, reactionTemplate: '',
    },
  }));
  // A compiled what-if as the compiler leaves it: no written leaders, so Paracosm writes each run's.
  writeFileSync(join(directory, 'watch-unwritten-leaders.json'), JSON.stringify({
    ...scenario,
    id: 'watch-unwritten-leaders',
    presets: [],
    dataDrivenHooks: {
      directorInstructions: '', departments: {}, postureRules: [], fingerprintAxes: [], politics: {}, reactionTemplate: '',
    },
  }));
  mars.id = 'watch-eight-figures';
  mars.ui.headerMetrics.push(
    { id: 'waterLitersPerDay', format: 'number' },
    { id: 'pressurizedVolumeM3', format: 'number' },
  );
  writeFileSync(join(directory, 'watch-eight-figures.json'), JSON.stringify(mars));
}

const artifact = JSON.parse(readFileSync(
  new URL('../../tests/fixtures/runArtifact-v0.8-turn-loop.json', import.meta.url), 'utf8',
)) as RunArtifact;

export const legacyBar = { bar: 44, boldChance: 70, clearsBar: true, choseBold: true, departs: false, departureFact: '', unexplained: false };

export function watchPairResult(leader: string) {
  return {
    leader,
    summary: { morale: 0.87, population: 10 },
    artifact: {
      ...artifact,
      scenarioExtensions: {
        ...artifact.scenarioExtensions,
        paracosmInternal: {
          leader: { name: leader },
          commanderDecisions: [1, 2].map(turn => ({ turn, eventIndex: 0, barCheck: legacyBar })),
        },
      },
    },
  };
}

/**
 * A leader's result Reports can fork from: a real Mars kernel snapshot at
 * the end of each of its turns.
 */
export function watchPairForkableResult(leader: string, turns: number) {
  const { id, setup } = marsScenario;
  const kernel = new SimulationKernel(11, leader, [], { startTime: setup.defaultStartTime, scenario: marsScenario });
  const result = watchPairResult(leader);
  const kernelSnapshotsPerTurn = Array.from({ length: turns }, (_, i) => {
    kernel.advanceTurn(i + 1, setup.defaultStartTime + i + 1, marsScenario.hooks?.progressionHook);
    return kernel.toSnapshot(id);
  });
  return { ...result, artifact: { ...result.artifact, scenarioExtensions: { ...result.artifact.scenarioExtensions, kernelSnapshotsPerTurn } } };
}

export function watchPairVerdict(names: string[]) {
  const score = { survival: 7, prosperity: 8, morale: 7, innovation: 8 };
  const stats = { population: 10, morale: 0.87, food: 14, power: 410, modules: 7, science: 46, tools: 0 };
  return {
    winner: 'B',
    winnerName: names[1],
    leaderA: { name: names[0] }, leaderB: { name: names[1] },
    verdictModel: 'fixture-judge',
    headline: 'Stored water protected the colony.',
    summary: 'The second colony kept more water available.',
    keyDivergence: 'The reserve supplied the wells through the dust season.',
    scores: { a: score, b: score },
    finalStats: { a: stats, b: stats },
  };
}

const departments = ['medical', 'engineering', 'agriculture'];
const choices = ['Ration the water for the greenhouse.', 'Keep a reserve of water.'];
const replayNames = ['Aria Chen', 'Dietrich Voss'];
const outcomes = ['risky_success', 'conservative_success', 'risky_failure', 'conservative_failure'];

export function watchPairFrames(names: string[], phase: 'crisis' | 'departments' | 'decisions', turn: number, colonySize?: number) {
  const time = 2035 + (turn - 1) * 8;
  const count = turn === 1 ? 3 : turn === 2 ? 2 : 1;
  return names.flatMap((name, place) => {
    const [start, event, department, report, pending, decision, outcome, done] =
      framesToSimEvents(leaderTurn(name, turn, departments[place], [], []));
    const title = turn === 1 ? 'Landfall' : place === 0 ? 'Dust Season' : 'Water Shortage';
    const at = { turn, time };
    const indexed = Array.from({ length: count }, (_, eventIndex) => {
      const slot = 2 * eventIndex + place;
      const bar = [36, 57, 81][slot];
      const choseBold = slot % 2 === 0;
      const boldChance = slot === 2 ? 62 : 80;
      const clearsBar = boldChance >= bar;
      const departureFact = slot === 2 ? 'the water reserve was empty' : slot === 1 ? 'the greenhouse was secure' : '';
      const fallback = slot === 5;
      const fields = { ...at, eventIndex, totalEvents: count };
      if (phase === 'crisis') return [{ ...event, data: { ...event.data, ...fields, title, description: 'Choose a site with enough water to support the colony. The nearest site has deep ice but very little power. Another site has more room for panels and fewer places to drill. Both colonies must decide before the next storm.', aiWrittenFields: ['title', 'description'] } }];
      if (phase === 'departments') return [department, report, pending].map(frame => ({ ...frame, data: { ...frame.data, ...fields } }));
      return [
        { ...decision, data: { ...decision.data, ...fields, decision: turn <= 2 ? choices[place] : `Turn ${turn}: ${choices[place]}`, selectedPolicies: ['Retain a reserve'], aiWrittenFields: fallback ? [] : ['decision', 'rationale', 'reasoning', 'selectedPolicies'] } },
        { ...outcome, data: {
          ...outcome.data, ...fields, outcome: outcomes[slot % outcomes.length], systemDeltas: { morale: 0.02, population: -1 },
          ...(bar === undefined || turn === 2 ? {} : { barCheck: { bar, boldChance, clearsBar, choseBold, departs: clearsBar !== choseBold, departureFact, unexplained: false } }),
        } },
      ];
    }).flat();
    if (phase === 'crisis') return [{ ...start, data: { ...start.data, ...at, title, totalEvents: count } }, ...indexed];
    if (phase === 'departments') return indexed;
    const roster = crewOf(name, turn, colonySize && place === 1 ? departments.slice(1) : departments, colonySize ?? 8 + turn + place);
    if (colonySize) {
      for (const [index, person] of roster.entries()) {
        person.name = `${place === 0 ? 'North' : 'South'} ${person.name}`;
        person.featured = index < 6;
        if (place === 1) person.psychScore = 1 - person.psychScore;
        if (index === 0) person.childrenIds = [roster[6 + place].agentId];
        if (index === colonySize - 1 && place === 1 && turn > 1) person.alive = false;
      }
    }
    const [snapshot] = framesToSimEvents([systemsSnapshot(name, turn, time, roster)]);
    const metrics = {
      morale: 0.87,
      population: 8 + turn + place,
      foodMonthsReserve: 18 + turn - place / 2,
      ...(turn === 4 && place === 1 ? {} : { powerKw: 400 + turn * 10 + place }),
      infrastructureModules: 3 + Math.floor(turn / 2),
      scienceOutput: turn * (place === 0 ? 3 : 2),
    };
    return [...indexed, ...(turn === 4 && place === 1 ? [] : [snapshot]), { ...done, data: { ...done.data, ...at, metrics } }];
  });
}

/** A saved pair made from the same recorded frames as the live fixture. */
export function watchPairReplay(turns: number, stopped = false, colonySize?: number) {
  const events = Array.from({ length: turns }, (_, i) =>
    (['crisis', 'departments', 'decisions'] as const).flatMap(phase => watchPairFrames(replayNames, phase, i + 1, colonySize)),
  ).flat();
  return {
    schemaVersion: 3,
    events: stopped
      ? [...events, { type: 'sim_aborted', data: { reason: 'user_aborted', completedTurns: turns } }]
      : events,
    ...(stopped ? {} : { verdict: watchPairVerdict(replayNames) }),
  };
}
