/**
 * The stream of one finished Mars Genesis pair run whose forges carry their
 * traces, as the orchestrator emits them (src/runtime/orchestrator/forge-trace.ts):
 * the code, the tests with what each gave, the judge's words, and the stage
 * where each forge ended. The runs of pair-run.ts and forge-fixtures.ts are
 * runs saved before traces.
 *
 * Eight tools from ten forges, one for each way a forge ends:
 *
 *   Aria Chen
 *     engineering 1   mars_landing_site_score     passed; three tests, one with another answer than expected
 *     agriculture 1   water_ration_index          rejected by the judge; one test threw, one gave another answer
 *     engineering 2   dust_storm_shelter_plan     refused at Code: its code is asynchronous
 *     agriculture 2   water_ration_index          forged again, passed
 *   Dietrich Voss
 *     medical 1       perchlorate_water_response_score   passed; its code was cut at the trace's cap
 *     engineering 1   radiation_dose_budget       not judged: the judge's reply could not be read
 *     governance 2    rover_route_planner         passed; it chains two tools
 *     psychology 2    crew_morale_index           rejected by the judge; the run did not keep its trace
 *     engineering 2   habitat_pressure_check      refused at Code, then forged again in the same event, passed
 *
 * Importing this file starts nothing: the cohort server stores these frames.
 */
import type { RunForgeTrace } from '../../src/runtime/orchestrator/forge-trace.js';
import {
  ARIA, DEPARTMENTS, DIETRICH, HABITAT, LANDING, LANDING_TEXT, MORALE, RADIATION, RATION, ROVER, SCENARIO, SHELTER, SHELTER_REASON, WATER, WATER_TEXT,
} from './pair-run.js';
import { crewOf, departmentReport, forge, frame, leaderTurn, systemsSnapshot, tool } from './run-frames.js';

/** The name the cohort server stores this run under. */
export const TRACED_PAIR = 'Mars Genesis · traced pair';

export const LANDING_CODE = [
  'function execute(input) {',
  '  const radiation = Math.max(0, 1 - input.radiation_msv_per_day / 0.8);',
  '  const ice = Math.min(1, Math.max(0, input.ice_index));',
  '',
  '  // Ice counts for more: a crew can shelter from a dose, and cannot make water.',
  '  const score = Math.round((radiation * 40 + ice * 60) * 10) / 10;',
  "  const tier = score >= 70 ? 'A' : score >= 45 ? 'B' : 'C';",
  '',
  '  return { score, tier };',
  '}',
  '',
].join('\n');
export const LANDING_WHY = 'No tool I have weighs radiation against ice in one number, and the site has to be chosen this turn.';
export const LANDING_JUDGE = 'The code weighs both readings, clamps the ice index and rounds once. Every test ran and returned the two declared fields.';
export const RATION_JUDGE = 'The first test reads a field that is not there and throws, so a department could not rely on the index.';
export const SHELTER_CODE = "async function execute(input) {\n  const plan = await choose(input.crew);\n  return { plan };\n}";
export const MORALE_TRACE_BYTES = 146_812;
/** The code of a tool whose trace kept only its start. */
const LONG_CODE = `function execute(input) {\n  const table = [${Array.from({ length: 60 }, (_, i) => i * 3).join(', ')}];\n  return { score: table[input.reading] };\n}`;
export const WATER_CODE_BYTES = 81_930;

const AT = '2026-11-16T01:52:10.000Z';
const RUNNER = { name: 'paracosm-quickjs-wasm', isolates: true };
const fields = (...names: string[]) => ({
  type: 'object', properties: Object.fromEntries(names.map((name) => [name, { type: 'number' }])), required: names,
});

type Parts = Partial<Omit<RunForgeTrace, 'provenance' | 'sizes'>> & Pick<RunForgeTrace, 'forgeId' | 'outcome' | 'stage'> & { cut?: string[] };

/** A forge's trace in AgentOS's shape, with the run's model and judge as its writers. */
function traced({ cut = [], ...parts }: Parts): RunForgeTrace {
  const author = { kind: 'model', aiGenerated: true, provider: 'openai', modelSource: 'requested', at: AT } as const;
  return {
    traceVersion: 1,
    recordedBy: 'engine',
    via: 'forge_tool',
    toolName: null,
    mode: 'sandbox',
    reason: null,
    startedAt: AT,
    finishedAt: AT,
    durationMs: 2_310,
    request: null,
    justification: null,
    tests: [],
    executor: null,
    verdict: null,
    judgeDetail: null,
    provenance: {
      provenanceVersion: 1,
      request: { ...author, role: 'forging_agent', model: 'gpt-5.4-mini' },
      justification: parts.justification ? { ...author, role: 'forging_agent', model: 'gpt-5.4-mini' } : null,
      verdict: parts.verdict ? { ...author, role: 'judge', model: 'gpt-5.4-nano' } : null,
      testResults: null,
    },
    sizes: { traceBytes: 0, codeBytes: null, cut, testsOmitted: 0 },
    ...parts,
  };
}

const verdict = (approved: boolean, confidence: number, reasoning: string) => ({
  approved, confidence, safety: 1, correctness: approved ? 1 : 0, determinism: 1, bounded: 1, reasoning,
});

const DETAIL = {
  judgeModel: 'gpt-5.4-nano', replyParsed: true, judgeError: null, judgeApproved: true, safetyPassed: true, safetyConcerns: [],
  correctnessPassed: true, failedTests: [], deterministic: true, determinismReasoning: 'It reads its input alone.',
  bounded: true, boundedReasoning: 'It has no loop.',
} as const;

const landing = traced({
  forgeId: 'forge_landing', outcome: 'approved', stage: 'approved', toolName: LANDING, justification: LANDING_WHY, executor: RUNNER,
  request: {
    name: LANDING, description: LANDING_TEXT,
    inputSchema: {
      type: 'object',
      properties: {
        radiation_msv_per_day: { type: 'number', description: 'Surface dose a day, in millisieverts.' },
        ice_index: { type: 'number', description: 'Subsurface ice, from 0 to 1.' },
      },
      required: ['radiation_msv_per_day', 'ice_index'],
    },
    outputSchema: { type: 'object', properties: { score: { type: 'number' }, tier: { type: 'string' } }, required: ['score', 'tier'] },
    implementation: { mode: 'sandbox', code: LANDING_CODE, allowlist: [] },
  },
  tests: [
    {
      index: 0, input: { radiation_msv_per_day: 0.2, ice_index: 0.9 }, expectedOutput: { score: 84, tier: 'A' }, ran: true,
      result: { success: true, output: { score: 84, tier: 'A' } },
    },
    {
      index: 1, input: { radiation_msv_per_day: 0.67, ice_index: 0.4 }, expectedOutput: { score: 35, tier: 'C' }, ran: true,
      result: { success: true, output: { score: 30.5, tier: 'C' } },
    },
    {
      index: 2, input: { radiation_msv_per_day: 0.8, ice_index: 0 }, expectedOutput: { score: 0, tier: 'C' }, ran: true,
      result: { success: true, output: { score: 0, tier: 'C' } },
    },
  ],
  verdict: verdict(true, 0.98, LANDING_JUDGE),
  judgeDetail: DETAIL,
});

const rationCode = 'function execute(input) {\n  return { index: input.reserve_litres.value / input.crew };\n}';
const rationRequest = (code: string) => ({
  name: RATION, description: 'Indexes the water ration against the reserve.', inputSchema: fields('reserve_litres', 'crew'), outputSchema: fields('index'),
  implementation: { mode: 'sandbox' as const, code, allowlist: [] },
});
const rationRejected = traced({
  forgeId: 'forge_ration_1', outcome: 'rejected', stage: 'judge_rejected', toolName: RATION, executor: RUNNER, reason: RATION_JUDGE,
  request: rationRequest(rationCode),
  tests: [
    { index: 0, input: { reserve_litres: 900, crew: 30 }, expectedOutput: { index: 30 }, ran: true, result: { success: true, output: { index: null } } },
    {
      index: 1, input: { crew: 30 }, expectedOutput: {}, ran: true,
      result: { success: false, error: "TypeError: cannot read property 'value' of undefined" },
    },
  ],
  verdict: verdict(false, 0.41, RATION_JUDGE),
  judgeDetail: { ...DETAIL, judgeApproved: false, correctnessPassed: false, failedTests: [2], bounded: null, boundedReasoning: null },
});
const rationPassed = traced({
  forgeId: 'forge_ration_2', outcome: 'approved', stage: 'approved', toolName: RATION, executor: RUNNER,
  request: rationRequest('function execute(input) {\n  return { index: input.reserve_litres / input.crew };\n}'),
  tests: [{ index: 0, input: { reserve_litres: 900, crew: 30 }, expectedOutput: { index: 30 }, ran: true, result: { success: true, output: { index: 30 } } }],
  verdict: verdict(true, 0.91, 'It divides the reserve by the crew, as its description says.'),
  judgeDetail: DETAIL,
});

const shelter = traced({
  forgeId: 'forge_shelter', recordedBy: 'wrapper', outcome: 'refused', stage: 'host_refused', toolName: SHELTER, reason: SHELTER_REASON,
  request: {
    name: SHELTER, description: 'Plans where the crew shelters in a dust storm.', inputSchema: fields('crew'), outputSchema: fields('plan'),
    implementation: { mode: 'sandbox', code: SHELTER_CODE, allowlist: [] },
  },
  tests: [{ index: 0, input: { crew: 30 }, expectedOutput: { plan: 2 }, ran: false }],
});

const water = traced({
  forgeId: 'forge_water', outcome: 'approved', stage: 'approved', toolName: WATER, executor: RUNNER, cut: ['request.implementation.code'],
  request: {
    name: WATER, description: WATER_TEXT, inputSchema: fields('reading'), outputSchema: fields('score'),
    implementation: { mode: 'sandbox', code: { $trace: 'cut', bytes: WATER_CODE_BYTES, head: LONG_CODE }, allowlist: [] },
  },
  tests: [{ index: 0, input: { reading: 4 }, expectedOutput: {}, ran: true, result: { success: true, output: { score: 12 } } }],
  verdict: verdict(true, 0.97, ''),
  judgeDetail: DETAIL,
});

/** Written on one line, as the models often write a tool. */
export const RADIATION_CODE = 'function execute(input){try{const dose=Number.isFinite(+input.dose_msv_per_day)?Math.max(0,+input.dose_msv_per_day):0;const spent=dose*180;const budget_msv=Math.max(0,600-spent);return{budget_msv};}catch(e){return{budget_msv:0};}}';
const radiation = traced({
  forgeId: 'forge_radiation', outcome: 'rejected', stage: 'judge_rejected', toolName: RADIATION, executor: RUNNER, reason: 'The judge gave no verdict.',
  request: {
    name: RADIATION, description: 'Budgets the radiation dose left for a crew member.', inputSchema: fields('dose_msv_per_day'), outputSchema: fields('budget_msv'),
    implementation: { mode: 'sandbox', code: RADIATION_CODE, allowlist: [] },
  },
  tests: [{ index: 0, input: { dose_msv_per_day: 0.7 }, expectedOutput: { budget_msv: 474 }, ran: true, result: { success: true, output: { budget_msv: 474 } } }],
  verdict: verdict(false, 0, 'The judge gave no verdict.'),
  judgeDetail: {
    ...DETAIL, replyParsed: false, judgeError: 'reply_unparsable', judgeApproved: null, safetyPassed: null, correctnessPassed: null,
    deterministic: null, determinismReasoning: null, bounded: null, boundedReasoning: null,
  },
});

const rover = traced({
  forgeId: 'forge_rover', outcome: 'approved', stage: 'approved', toolName: ROVER, mode: 'compose',
  request: {
    name: ROVER, description: 'Plans a rover route between two sites.', inputSchema: fields('from', 'to'), outputSchema: fields('km'),
    implementation: { mode: 'compose', steps: [{ name: 'terrain', tool: LANDING, inputMapping: {} }, { name: 'route', tool: 'web_search', inputMapping: {} }] },
  },
  tests: [{ index: 0, input: { from: 1, to: 2 }, expectedOutput: { km: 14 }, ran: true, result: { success: true, output: { km: 14 } } }],
  verdict: verdict(true, 0.93, 'Both steps are tools the department already holds.'),
  judgeDetail: DETAIL,
});

const habitatText = 'Checks the habitat pressure against its limits.';
const habitatRequest = (code: string) => ({
  name: HABITAT, description: habitatText, inputSchema: fields('kpa'), outputSchema: fields('margin_kpa'),
  implementation: { mode: 'sandbox' as const, code, allowlist: [] },
});
const habitatRefused = traced({
  forgeId: 'forge_habitat_1', recordedBy: 'wrapper', outcome: 'refused', stage: 'host_refused', toolName: HABITAT, reason: SHELTER_REASON,
  request: habitatRequest('async function execute(input) {\n  return { margin_kpa: input.kpa - 52 };\n}'),
  tests: [{ index: 0, input: { kpa: 70 }, expectedOutput: { margin_kpa: 18 }, ran: false }],
});
const habitatPassed = traced({
  forgeId: 'forge_habitat_2', outcome: 'approved', stage: 'approved', toolName: HABITAT, executor: RUNNER,
  request: habitatRequest('function execute(input) {\n  return { margin_kpa: input.kpa - 52 };\n}'),
  tests: [{ index: 0, input: { kpa: 70 }, expectedOutput: { margin_kpa: 18 }, ran: true, result: { success: true, output: { margin_kpa: 18 } } }],
  verdict: verdict(true, 0.9, 'It takes the lower limit from the reading.'),
  judgeDetail: DETAIL,
});

const time = (turn: number): number => 2035 + (turn - 1) * 8;
const second = (n: number): string => `2026-11-16T01:52:${String(n).padStart(2, '0')}.000Z`;

/** A `forge_attempt` frame with its trace, whose stage and id stand beside it as the orchestrator sends them. */
function withTrace(leader: string, turn: number, department: string, name: string, text: string, confidence: number, at: number, trace: RunForgeTrace, more: Record<string, unknown> = {}): string {
  return forge(leader, turn, time(turn), department, name, text, confidence, {
    approved: trace.outcome === 'approved',
    ...(typeof trace.reason === 'string' ? { errorReason: trace.reason.slice(0, 240) } : {}),
    timestamp: second(at), forgeId: trace.forgeId, forgeOutcome: trace.outcome, stage: trace.stage, trace, ...more,
  });
}

const row = (turn: number, department: string, isReforge: boolean, rejected: boolean, confidence: number) => ({
  turn, time: time(turn), eventIndex: 0, eventTitle: turn === 1 ? 'Landfall' : 'Dust Season', department,
  output: rejected ? null : JSON.stringify({ score: 82 }), isReforge, rejected, confidence,
});

/** The run's frames. */
export function tracedPairFrames(): string[] {
  const [A, D] = [ARIA.name, DIETRICH.name];
  const failed = { approved: false, output: null };
  const landed = row(1, 'engineering', true, false, 0.98);
  return [
    frame('active_scenario', { id: SCENARIO.id, name: SCENARIO.name, runKey: 'a-traced-pair-run', forkedFrom: null }),
    frame('status', { phase: 'starting', maxTurns: 2, customEvents: [] }),
    frame('status', { phase: 'parallel', actors: [ARIA, DIETRICH] }),

    ...leaderTurn(A, 1, 'engineering',
      [withTrace(A, 1, 'engineering', LANDING, LANDING_TEXT, 0.98, 10, landing)],
      [tool(LANDING, LANDING_TEXT, 'engineering', 1, true, 0.98, { history: [landed] })]),
    ...leaderTurn(D, 1, 'medical',
      [withTrace(D, 1, 'medical', WATER, WATER_TEXT, 0.97, 12, water)],
      [tool(WATER, WATER_TEXT, 'medical', 1, true, 0.97, { history: [row(1, 'medical', true, false, 0.97)] })]),
    ...departmentReport(A, 1, 'agriculture',
      [withTrace(A, 1, 'agriculture', RATION, 'Indexes the water ration against the reserve.', 0, 16, rationRejected)],
      [tool(RATION, 'Indexes the water ration against the reserve.', 'agriculture', 1, true, 0, { ...failed, history: [row(1, 'agriculture', true, true, 0)] })]),
    ...departmentReport(D, 1, 'engineering',
      [withTrace(D, 1, 'engineering', RADIATION, 'Budgets the radiation dose left for a crew member.', 0, 20, radiation)],
      [tool(RADIATION, 'Budgets the radiation dose left for a crew member.', 'engineering', 1, true, 0, { ...failed, history: [row(1, 'engineering', true, true, 0)] })]),
    systemsSnapshot(A, 1, time(1), crewOf(A, 1, DEPARTMENTS, 30)),
    systemsSnapshot(D, 1, time(1), crewOf(D, 1, DEPARTMENTS, 30)),

    ...leaderTurn(A, 2, 'engineering',
      [withTrace(A, 2, 'engineering', SHELTER, 'Plans where the crew shelters in a dust storm.', 0, 30, shelter)],
      [tool(LANDING, LANDING_TEXT, 'engineering', 1, false, 0.98, { history: [landed, row(2, 'engineering', false, false, 0.98)] })]),
    ...leaderTurn(D, 2, 'governance',
      [withTrace(D, 2, 'governance', ROVER, 'Plans a rover route between two sites.', 0.93, 34, rover, { mode: 'compose' })],
      [tool(ROVER, 'Plans a rover route between two sites.', 'governance', 2, true, 0.93, { mode: 'compose', history: [row(2, 'governance', true, false, 0.93)] })]),
    ...departmentReport(A, 2, 'agriculture',
      [withTrace(A, 2, 'agriculture', RATION, 'Indexes the water ration against the reserve.', 0.91, 38, rationPassed)],
      [tool(RATION, 'Indexes the water ration against the reserve.', 'agriculture', 1, false, 0.91, {
        history: [row(1, 'agriculture', true, true, 0), row(2, 'agriculture', true, false, 0.91)],
      })]),
    ...departmentReport(D, 2, 'psychology',
      [forge(D, 2, time(2), 'psychology', MORALE, "Indexes crew morale from the week's check-ins.", 0, {
        approved: false, errorReason: 'The judge did not approve it.', timestamp: second(42),
        forgeId: 'forge_morale', forgeOutcome: 'rejected', stage: 'judge_rejected', trace: null, traceBytes: MORALE_TRACE_BYTES,
      })],
      [tool(MORALE, "Indexes crew morale from the week's check-ins.", 'psychology', 2, true, 0, { ...failed, history: [row(2, 'psychology', true, true, 0)] })]),
    ...departmentReport(D, 2, 'engineering',
      [
        withTrace(D, 2, 'engineering', HABITAT, habitatText, 0, 46, habitatRefused),
        withTrace(D, 2, 'engineering', HABITAT, habitatText, 0.9, 48, habitatPassed),
      ],
      [tool(HABITAT, habitatText, 'engineering', 2, true, 0.9, { history: [row(2, 'engineering', true, false, 0.9)] })]),
    systemsSnapshot(A, 2, time(2), crewOf(A, 2, DEPARTMENTS, 30)),
    systemsSnapshot(D, 2, time(2), crewOf(D, 2, DEPARTMENTS, 30)),

    frame('complete', { timestamp: '2026-11-16T01:55:39.000Z' }),
  ];
}
