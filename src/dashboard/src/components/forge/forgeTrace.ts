/**
 * A forge's trace as the forged tool view reads it.
 *
 * A run sends AgentOS's trace of each forge on its `forge_attempt` event
 * (src/runtime/orchestrator/forge-trace.ts): the code or the steps, each test
 * case with what it gave, the judge's verdict with its reasons, the runner
 * and the stage where the forge ended. The event comes off a stream or a
 * saved file, so every field is read as unknown and one that cannot be read
 * is left out, never guessed. A run saved before traces has none, and reads
 * null.
 *
 * AgentOS cuts a field at its cap and leaves a marker with the start it kept
 * and the whole length, and marks a value JSON cannot write; both are read
 * here, so the view can say what was cut.
 */
import type { GlyphKind, StationId } from './forgeLine';
import { TESTS_WORDS, failedTestsLine } from './forgeWords';

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** How much of a field was kept, when it was cut: the characters kept, and the size of the whole, null where it is not known. */
export interface Cut { kept: number; bytes: number | null }

/** A text of the trace: whole, or the start that was kept. */
export interface KeptText { text: string; cut: Cut | null }

/** One line of a value: a field's name and its value as JSON, or the whole value under no name. */
export interface ValueLine {
  key: string | null;
  text: string;
  /** On what the code gave: this field is not the one the agent expected. */
  differs: boolean;
}

/** A value of a test as lines, or the start that was kept of one too long. */
export interface KeptValue { lines: ValueLine[]; cut: Cut | null }

/**
 * How a test ended.
 * - matched: every field the agent expected came back as expected.
 * - different: it ran and gave another answer.
 * - ran: it ran, and there is no expected answer to hold it to, or one of the two was cut.
 * - threw: the code ended with an error.
 * - notRun: the forge stopped before it.
 */
export type TestResult = 'matched' | 'different' | 'ran' | 'threw' | 'notRun';

/** One test case of the request: what it gave the code, the answer the agent expected, and what came back. */
export interface TracedTest {
  /** Its place in the request, from 1. */
  n: number;
  input: KeptValue | null;
  expected: KeptValue | null;
  got: KeptValue | null;
  result: TestResult;
  error: string | null;
}

/** One of the judge's four checks: its answer, and the words it gave for it. */
export interface JudgeCheck {
  id: 'safe' | 'correct' | 'repeatable' | 'finishes';
  /** True, false, or null where the judge gave none. */
  passed: boolean | null;
  words: string[];
}

/** What the judge said of a forge: its verdict, its words and its four checks, or why it gave none. */
export interface TracedJudge {
  /** Why the judge gave no verdict, when its call failed or its reply could not be read. */
  error: 'llm_call_failed' | 'reply_unparsable' | null;
  reasoning: KeptText | null;
  /** The verdict that decided the forge: AgentOS passes a tool its judge marked safe and correct, and no other. */
  approved: boolean | null;
  /** The judge's own closing answer where the verdict went the other way; null where the two agree, or it gave none. */
  overruled: 'yes' | 'no' | null;
  /** The judge's own confidence, on a rejection too; null when it gave none. */
  confidence: number | null;
  /** The model the run asked to judge: another can have answered. */
  model: string | null;
  /** Null when the judge's reply held no checks. */
  checks: JudgeCheck[] | null;
}

/** One step of a tool that chains other tools: its name and the tool it calls. */
export interface TracedStep { name: string; tool: string }

/** One forge as the view reads it: how it ended and where, what was asked, the tests, the judge and the runner. */
export interface ForgeTraceView {
  outcome: 'approved' | 'rejected' | 'refused' | 'failed';
  stage: string;
  /** The station the stage belongs to; null for a stage this page does not know. */
  station: StationId | null;
  reason: KeptText | null;
  /** Why the agent made the tool, in its own words. */
  justification: KeptText | null;
  mode: 'sandbox' | 'compose' | null;
  code: KeptText | null;
  /** The steps of a tool that chains other tools; null when it is code, or its steps were cut. */
  steps: TracedStep[] | null;
  /** What the code asked to be granted. */
  granted: string[];
  inputSchema: unknown;
  outputSchema: unknown;
  tests: TracedTest[];
  /** Tests the trace left out past the first 16. */
  testsLeftOut: number;
  /** The code was handed to its runner by at least one test: one that is no code at all stops each test before that. */
  codeRan: boolean;
  runner: { name: string; isolates: boolean } | null;
  judge: TracedJudge | null;
  /** The model the department was asked to run on. */
  author: string | null;
}

// ── Reading a field ─────────────────────────────────────────────────────

const isCut = (value: unknown): value is { bytes: number | null; head: string } =>
  isObject(value) && value.$trace === 'cut' && typeof value.head === 'string';

const isUnwritable = (value: unknown): value is { kind: string } =>
  isObject(value) && value.$trace === 'unserializable';

const cutOf = (value: { bytes: number | null; head: string }): Cut => ({
  kept: value.head.length,
  bytes: typeof value.bytes === 'number' && Number.isFinite(value.bytes) ? value.bytes : null,
});

function readText(value: unknown): KeptText | null {
  if (typeof value === 'string') return value === '' ? null : { text: value, cut: null };
  if (isCut(value)) return { text: value.head, cut: cutOf(value) };
  return null;
}

const readString = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const readBoolean = (value: unknown): boolean | null => (typeof value === 'boolean' ? value : null);

/** A value as one line of JSON, with a value JSON cannot write named by its kind. */
function inline(value: unknown): string {
  if (isUnwritable(value)) return `(${value.kind})`;
  if (isCut(value)) return `${value.head}…`;
  return JSON.stringify(value) ?? 'undefined';
}

/** Two numbers are one answer when they differ by a rounding of the last digits alone, however small they are. */
const sameNumber = (a: number, b: number): boolean =>
  a === b || Math.abs(a - b) <= Math.max(Number.EPSILON, 1e-9 * Math.max(Math.abs(a), Math.abs(b)));

/** Whether what came back holds every part the agent expected; a list must match whole. */
function answers(expected: unknown, got: unknown): boolean {
  if (typeof expected === 'number' && typeof got === 'number') return sameNumber(expected, got);
  if (Array.isArray(expected)) {
    return Array.isArray(got) && got.length === expected.length && expected.every((value, i) => answers(value, got[i]));
  }
  if (isObject(expected)) {
    return isObject(got) && Object.entries(expected).every(([key, value]) => key in got && answers(value, got[key]));
  }
  return expected === got;
}

/** A value as lines: one a field for an object that has any, and one for each expected field that did not come back; else one line. */
function readValue(value: unknown, expected?: unknown): KeptValue | null {
  if (value === undefined) return null;
  if (isCut(value)) return { lines: [{ key: null, text: value.head, differs: false }], cut: cutOf(value) };
  const fields = isObject(value) && !isUnwritable(value) ? value : null;
  const missing = fields && isObject(expected) ? Object.keys(expected).filter((key) => !(key in fields)) : [];
  if (fields && Object.keys(fields).length + missing.length > 0) {
    return {
      lines: [
        ...Object.entries(fields).map(([key, field]) => ({
          key,
          text: inline(field),
          differs: isObject(expected) && key in expected && !answers(expected[key], field),
        })),
        ...missing.map((key) => ({ key, text: TESTS_WORDS.notGiven, differs: true })),
      ],
      cut: null,
    };
  }
  return { lines: [{ key: null, text: inline(value), differs: expected !== undefined && !answers(expected, value) }], cut: null };
}

/** An expected answer that says something: AgentOS writes `{}` for a test case that gave none, and a null is the agent's own. */
const saysSomething = (expected: unknown): boolean =>
  expected !== undefined && !(isObject(expected) && Object.keys(expected).length === 0);

/** What AgentOS answers a test whose code it did not hand to the runner, since it does not parse or was refused first. */
const BEFORE_THE_CODE = /^(SyntaxError before execution|Code validation failed)\b/;

function readTest(raw: unknown, place: number): TracedTest | null {
  if (!isObject(raw)) return null;
  const n = typeof raw.index === 'number' ? raw.index + 1 : place + 1;
  const asked = saysSomething(raw.expectedOutput) ? raw.expectedOutput : undefined;
  const run = isObject(raw.result) ? raw.result : null;
  const base = { n, input: readValue(raw.input), expected: readValue(asked) };
  if (raw.ran !== true || run === null) return { ...base, got: null, result: 'notRun', error: null };
  if (run.success !== true) {
    return { ...base, got: readValue(run.output), result: 'threw', error: readText(run.error)?.text ?? null };
  }
  const comparable = asked !== undefined && !isCut(asked) && !isCut(run.output);
  return {
    ...base,
    got: readValue(run.output, comparable ? asked : undefined),
    result: !comparable ? 'ran' : answers(asked, run.output) ? 'matched' : 'different',
    error: null,
  };
}

function readSteps(raw: unknown): TracedStep[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.filter(isObject).map((step, i) => ({
    name: readString(step.name) ?? `Step ${i + 1}`,
    tool: readString(step.tool) ?? '',
  }));
}

function readJudge(trace: Fields): TracedJudge | null {
  const verdict = isObject(trace.verdict) ? trace.verdict : null;
  const detail = isObject(trace.judgeDetail) ? trace.judgeDetail : null;
  if (!verdict && !detail) return null;
  const error = detail?.judgeError === 'llm_call_failed' || detail?.judgeError === 'reply_unparsable' ? detail.judgeError : null;
  const provenance = isObject(trace.provenance) ? trace.provenance : {};
  const by = isObject(provenance.verdict) ? provenance.verdict : {};
  const listed = (values: unknown): string[] =>
    (Array.isArray(values) ? values : []).flatMap((value) => readText(value)?.text ?? []);
  const failed = Array.isArray(detail?.failedTests) ? detail.failedTests.filter((n): n is number => typeof n === 'number') : [];
  const approved = readBoolean(verdict?.approved);
  const answer = error === null ? readBoolean(detail?.judgeApproved) : null;
  return {
    error,
    approved,
    overruled: approved === null || answer === null || answer === approved ? null : answer ? 'yes' : 'no',
    reasoning: error === null ? readText(verdict?.reasoning) : null,
    confidence: typeof verdict?.confidence === 'number' ? verdict.confidence : null,
    model: readString(detail?.judgeModel) ?? readString(by.model),
    checks: detail === null || error !== null ? null : [
      { id: 'safe', passed: readBoolean(detail.safetyPassed), words: listed(detail.safetyConcerns) },
      {
        id: 'correct',
        passed: readBoolean(detail.correctnessPassed),
        words: failed.length > 0 ? [failedTestsLine(failed)] : [],
      },
      { id: 'repeatable', passed: readBoolean(detail.deterministic), words: listed([detail.determinismReasoning]) },
      { id: 'finishes', passed: readBoolean(detail.bounded), words: listed([detail.boundedReasoning]) },
    ],
  };
}

// ── The stage on the line ───────────────────────────────────────────────

/** Each stage code of AgentOS's trace on the station it belongs to. `thrown` names no station. */
const STATION_OF_STAGE: Readonly<Record<string, StationId>> = {
  guardrail_refused: 'request',
  schema_check: 'request',
  shape_check: 'request',
  name_refused: 'request',
  description_missing: 'request',
  self_change_refused: 'request',
  refused_before_approval: 'request',
  engine_disabled: 'request',
  orchestrator_refused: 'request',
  permission_check_failed: 'request',
  human_denied: 'request',
  approval_timed_out: 'request',
  approval_failed: 'request',
  host_refused: 'code',
  sandbox_disabled: 'code',
  allowlist_unknown: 'code',
  effects_need_ceiling: 'code',
  capability_not_granted: 'code',
  code_validation: 'code',
  compose_refused: 'code',
  executor_unavailable: 'tests',
  test_responses_refused: 'tests',
  compose_needs_step_output: 'tests',
  caller_context_required: 'tests',
  judge_rejected: 'judge',
  test_output_unserializable: 'added',
  compose_refused_after_judge: 'added',
  step_cycle: 'added',
  removed_while_forging: 'added',
  activation_failed: 'added',
  registration_failed: 'added',
  approved: 'added',
};

const OUTCOMES = ['approved', 'rejected', 'refused', 'failed'] as const;

/** Reads a `forge_attempt` event's trace; null when it holds none, or one that is no trace. */
export function readForgeTrace(raw: unknown): ForgeTraceView | null {
  if (!isObject(raw)) return null;
  const outcome = OUTCOMES.find((one) => one === raw.outcome);
  if (!outcome || typeof raw.stage !== 'string') return null;
  const request = isObject(raw.request) ? raw.request : {};
  const made = isObject(request.implementation) ? request.implementation : {};
  const provenance = isObject(raw.provenance) ? raw.provenance : {};
  const by = isObject(provenance.request) ? provenance.request : {};
  const sizes = isObject(raw.sizes) ? raw.sizes : {};
  const runner = isObject(raw.executor) && typeof raw.executor.name === 'string'
    ? { name: raw.executor.name, isolates: raw.executor.isolates === true }
    : null;
  const tests = (Array.isArray(raw.tests) ? raw.tests : []).flatMap((test, i) => readTest(test, i) ?? []);
  return {
    outcome,
    stage: raw.stage,
    station: STATION_OF_STAGE[raw.stage] ?? null,
    reason: readText(raw.reason),
    // A model that gave no reason may have written null for it, which AgentOS keeps as its text.
    justification: raw.justification === 'null' ? null : readText(raw.justification),
    mode: raw.mode === 'sandbox' || raw.mode === 'compose' ? raw.mode : null,
    code: made.mode === 'compose' ? null : readText(made.code),
    steps: made.mode === 'compose' ? readSteps(made.steps) : null,
    granted: (Array.isArray(made.allowlist) ? made.allowlist : []).flatMap((name) => readText(name)?.text ?? []),
    inputSchema: request.inputSchema,
    outputSchema: request.outputSchema,
    tests,
    testsLeftOut: typeof sizes.testsOmitted === 'number' && sizes.testsOmitted > 0 ? sizes.testsOmitted : 0,
    codeRan: tests.some((test) => test.result !== 'notRun' && !BEFORE_THE_CODE.test(test.error ?? '')),
    runner,
    judge: readJudge(raw),
    author: readString(by.model),
  };
}

/** Each trace as it was read, by its own object: a live run reads its events again on every one that arrives, and a trace never changes. */
const tracesRead = new WeakMap<object, ForgeTraceView | null>();

/**
 * What a `forge_attempt` event says of its forge: its trace, or, where the run
 * did not keep the trace, how the forge ended and where, with nothing of its
 * parts. Null on a run saved before traces.
 */
export function traceOfEvent(data: Record<string, unknown>): ForgeTraceView | null {
  const { trace } = data;
  if (!isObject(trace)) return readForgeTrace({ outcome: data.forgeOutcome, stage: data.stage });
  const known = tracesRead.get(trace);
  if (known !== undefined) return known;
  const read = readForgeTrace(trace);
  tracesRead.set(trace, read);
  return read;
}

/** The outcome's glyph and word: a judge that gave no verdict is told apart from a judge's no. */
export function traceGlyph(trace: Pick<ForgeTraceView, 'outcome' | 'judge'>): GlyphKind {
  switch (trace.outcome) {
    case 'approved': return 'passed';
    case 'rejected': return trace.judge?.error ? 'notJudged' : 'rejected';
    case 'refused': return 'refused';
    case 'failed': return 'failed';
  }
}

/** The last station a trace shows the forge got to, for a stop whose stage names none: an error thrown on the way, past Judge once it approved. */
export function lastStation(trace: Pick<ForgeTraceView, 'tests' | 'judge' | 'code' | 'steps'>): StationId {
  if (trace.judge) return trace.judge.approved === true ? 'added' : 'judge';
  if (trace.tests.some((test) => test.result !== 'notRun')) return 'tests';
  if (trace.code || trace.steps) return 'code';
  return 'request';
}

/** The tests with those that need a look first: a throw, then a different answer, then the rest, each in the request's order. */
export function testsInOrder(tests: readonly TracedTest[]): TracedTest[] {
  const place: Record<TestResult, number> = { threw: 0, different: 1, notRun: 2, ran: 3, matched: 4 };
  return [...tests].sort((a, b) => place[a.result] - place[b.result] || a.n - b.n);
}
