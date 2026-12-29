/**
 * The forge's line on a run's record. Each tool here is the dashboard's own
 * reading of a run's events: the events go through the game state reducer,
 * the registry is built from that state, and the line is read from the
 * registry's entry, as the trace and the toolbox read it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { SimEvent } from '../../hooks/useSSE';
import { computeGameState } from '../../hooks/useGameState';
import { buildToolRegistry } from '../../hooks/toolRegistry.helpers';
import { STATIONS, forgeLineModel, lineColour, toolGlyph } from './forgeLine';

const ARIA = 'Aria Chen';
const at = (turn: number) => ({ turn, time: 2035 + (turn - 1) * 8 });

/** A forge_attempt event as the orchestrator sends it when a forge ends. */
function forgeEnded(turn: number, department: string, name: string, approved: boolean, second: number): SimEvent {
  return {
    type: 'forge_attempt',
    leader: ARIA,
    data: {
      ...at(turn), eventIndex: 0, department, name,
      description: `Forged by ${department}.`, mode: 'sandbox',
      approved, confidence: approved ? 0.95 : 0,
      inputFields: ['reserve_litres'], outputFields: ['index'],
      timestamp: `2026-11-16T01:52:${String(second).padStart(2, '0')}.000Z`,
      ...(approved ? {} : { errorReason: 'Forged code here is synchronous: define a plain `function execute(input) { ... }` that returns its result directly.' }),
    },
  };
}

/** A department's report in a turn's first event: its start, its forges, and the report listing its tools. */
function departmentReport(turn: number, department: string, forges: SimEvent[], tools: Array<Record<string, unknown>>): SimEvent[] {
  return [
    { type: 'specialist_start', leader: ARIA, data: { ...at(turn), department, eventIndex: 0 } },
    ...forges,
    {
      type: 'specialist_done',
      leader: ARIA,
      data: { ...at(turn), department, summary: `${department} report for turn ${turn}.`, eventIndex: 0, citations: 0, citationList: [], risks: [], forgedTools: tools, recommendedActions: [] },
    },
  ];
}

/** A tool as a report lists it. */
const listed = (name: string, department: string, firstForgedTurn: number, approved: boolean) => ({
  name, description: `Forged by ${department}.`, mode: 'sandbox', approved, confidence: approved ? 0.95 : 0,
  inputFields: ['reserve_litres'], outputFields: ['index'], output: JSON.stringify({ index: 0.7 }),
  department, isNew: firstForgedTurn === 1, firstForgedTurn, firstForgedDepartment: department,
});

// Aria Chen's run: a tool that passed on its one forge, a tool whose one forge
// did not pass and that no report lists, and a tool that did not pass in turn 1
// and passed when it was forged again in turn 2.
const run = buildToolRegistry(computeGameState([
  ...departmentReport(1, 'engineering', [forgeEnded(1, 'engineering', 'mars_landing_site_score', true, 10)], [listed('mars_landing_site_score', 'engineering', 1, true)]),
  ...departmentReport(1, 'agriculture', [forgeEnded(1, 'agriculture', 'water_ration_index', false, 20)], []),
  ...departmentReport(2, 'engineering', [forgeEnded(2, 'engineering', 'dust_storm_shelter_plan', false, 30)], []),
  ...departmentReport(2, 'agriculture', [forgeEnded(2, 'agriculture', 'water_ration_index', true, 40)], [listed('water_ration_index', 'agriculture', 1, true)]),
], true));

const passedOnce = run.getEntryFor(0, 'mars_landing_site_score')!;
const didNotPassOnce = run.getEntryFor(0, 'dust_storm_shelter_plan')!;
const reforged = run.getEntryFor(0, 'water_ration_index')!;

test('an approved forge of a run with no trace fills five stations and opens Judge', () => {
  const m = forgeLineModel(passedOnce, 1);
  assert.deepEqual(STATIONS.map((s) => m.stations[s]), ['reached', 'reached', 'reached', 'reached', 'reached']);
  assert.equal(m.stop, null);
  assert.equal(m.deciding, 'judge');
  assert.deepEqual([m.spurs, m.branch], [[], null]);
});

test('a forge that did not pass reads Request reached, three unknown and Added not reached', () => {
  const m = forgeLineModel(didNotPassOnce, 1);
  assert.deepEqual(STATIONS.map((s) => m.stations[s]), ['reached', 'unknown', 'unknown', 'unknown', 'notReached']);
  assert.equal(m.stop, null);
  assert.equal(m.deciding, 'request');
});

test('the latest attempt of a re-forged tool carries a spur after Request for the attempt before it', () => {
  assert.equal(reforged.attempts.length, 2);
  const latest = forgeLineModel(reforged, 2);
  assert.deepEqual(latest.spurs, [{ attempt: 1, station: 'request', glyph: 'didNotPass' }]);
  assert.equal(latest.branch, null);
  assert.equal(latest.deciding, 'judge');
  const first = forgeLineModel(reforged, 1);
  assert.deepEqual(first.branch, { attempt: 2, station: 'request', glyph: 'passed' });
  assert.deepEqual(first.spurs, []);
  assert.deepEqual(STATIONS.map((s) => first.stations[s]), ['reached', 'unknown', 'unknown', 'unknown', 'notReached']);
  // An attempt number the tool does not hold, kept in an old address, reads as the nearest one it does.
  assert.deepEqual(forgeLineModel(reforged, 9), latest);
});

/** The line of a tool forged once in a run that keeps traces. */
function tracedLine(trace: Record<string, unknown>) {
  const forge = forgeEnded(1, 'engineering', 'site_score', trace.outcome === 'approved', 10);
  const entry = buildToolRegistry(computeGameState(
    departmentReport(1, 'engineering', [{ ...forge, data: { ...forge.data, trace } }], []), true,
  )).getEntryFor(0, 'site_score')!;
  return { line: forgeLineModel(entry, 1), glyph: toolGlyph(entry) };
}

test('a forge with its trace stops at the station its stage names, with the outcome\'s glyph there', () => {
  const refused = tracedLine({ outcome: 'refused', stage: 'host_refused' });
  assert.deepEqual(STATIONS.map((s) => refused.line.stations[s]), ['reached', 'stopped', 'notReached', 'notReached', 'notReached']);
  assert.deepEqual([refused.line.stop, refused.line.deciding, refused.glyph], [{ station: 'code', glyph: 'refused' }, 'code', 'refused']);

  const rejected = tracedLine({ outcome: 'rejected', stage: 'judge_rejected', verdict: { approved: false, confidence: 0.4, reasoning: 'No.' } });
  assert.deepEqual(STATIONS.map((s) => rejected.line.stations[s]), ['reached', 'reached', 'reached', 'stopped', 'notReached']);
  assert.deepEqual([rejected.line.deciding, rejected.glyph], ['judge', 'rejected']);

  const notJudged = tracedLine({ outcome: 'rejected', stage: 'judge_rejected', judgeDetail: { judgeError: 'llm_call_failed' } });
  assert.deepEqual([notJudged.line.stop, notJudged.glyph], [{ station: 'judge', glyph: 'notJudged' }, 'notJudged']);

  // An error thrown on the way names no station, so the line stops at the last one the trace shows.
  const thrown = tracedLine({ outcome: 'failed', stage: 'thrown', tests: [{ index: 0, input: {}, ran: true, result: { success: true, output: 1 } }] });
  assert.deepEqual([thrown.line.stop, thrown.glyph], [{ station: 'tests', glyph: 'failed' }, 'failed']);

  const approved = tracedLine({ outcome: 'approved', stage: 'approved' });
  assert.deepEqual([approved.line.stop, approved.line.deciding, approved.glyph], [null, 'judge', 'passed']);
});

test('a forge whose trace the run did not keep still stops at the station its event names', () => {
  const forge = forgeEnded(1, 'engineering', 'site_score', false, 10);
  const entry = buildToolRegistry(computeGameState(
    departmentReport(1, 'engineering', [{ ...forge, data: { ...forge.data, forgeOutcome: 'rejected', stage: 'judge_rejected', trace: null, traceBytes: 143_360 } }], []), true,
  )).getEntryFor(0, 'site_score')!;
  assert.deepEqual([forgeLineModel(entry, 1).stop, toolGlyph(entry), entry.attempts[0].traceLeftOut], [{ station: 'judge', glyph: 'rejected' }, 'rejected', 143_360]);
});

test('the attempt after one that passed leaves the line at Added, from either of the two', () => {
  const made = (second: number, outcome: string, stage: string): SimEvent => {
    const forge = forgeEnded(1, 'engineering', 'site_score', outcome === 'approved', second);
    return { ...forge, data: { ...forge.data, trace: { outcome, stage } } };
  };
  const entry = buildToolRegistry(computeGameState(
    departmentReport(1, 'engineering', [made(10, 'approved', 'approved'), made(20, 'refused', 'host_refused')], []), true,
  )).getEntryFor(0, 'site_score')!;
  assert.deepEqual(forgeLineModel(entry, 1).branch, { attempt: 2, station: 'added', glyph: 'refused' });
  assert.deepEqual(forgeLineModel(entry, 2).spurs, [{ attempt: 1, station: 'added', glyph: 'passed' }]);
});

test('a report-only tool reads from its report', () => {
  // A run saved before forge events were sent: the tool is in its department's report alone.
  const reportOnly = buildToolRegistry(computeGameState(
    departmentReport(1, 'engineering', [], [listed('mars_landing_site_score', 'engineering', 1, true)]),
    true,
  )).getEntryFor(0, 'mars_landing_site_score')!;
  assert.deepEqual(reportOnly.attempts, []);
  const m = forgeLineModel(reportOnly, 1);
  assert.deepEqual(STATIONS.map((s) => m.stations[s]), ['reached', 'reached', 'reached', 'reached', 'reached']);
  assert.equal(m.deciding, 'judge');
  assert.deepEqual([m.spurs, m.branch], [[], null]);
});

test('the line takes the run colour on a pair and the quiet tone from three actors', () => {
  assert.equal(lineColour(0, 2), 'var(--vis)');
  assert.equal(lineColour(1, 2), 'var(--eng)');
  assert.equal(lineColour(2, 24), 'var(--forge-quiet)');
  assert.equal(lineColour(299, 300), 'var(--forge-quiet)');
});
