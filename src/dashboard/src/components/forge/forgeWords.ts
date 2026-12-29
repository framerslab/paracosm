/**
 * Every word the forged tool view shows, in one place, so the components and
 * their tests read the same strings.
 */
import type { RecordOutcome } from '../../hooks/useToolRegistry';
import type { GlyphKind, StationId, StationState } from './forgeLine';
import type { ForgeTraceView, JudgeCheck, TestResult, TracedTest } from './forgeTrace';

/** The five stations' names, in the order a forge passes them. */
export const STATION_WORDS: Readonly<Record<StationId, string>> = {
  request: 'Request',
  code: 'Code',
  tests: 'Tests',
  judge: 'Judge',
  added: 'Added',
};

/** The one line a station shows when the record cannot say more. */
export const LINE_STATE_WORDS = {
  unknown: 'Unknown',
  notReached: 'Not reached',
} as const;

/** How a station's button names its state to a screen reader: "Request: reached", "Code: Unknown". */
export const STATION_STATE_NAMES: Readonly<Record<StationState, string>> = {
  reached: 'reached',
  stopped: 'stopped here',
  unknown: LINE_STATE_WORDS.unknown,
  notReached: LINE_STATE_WORDS.notReached,
};

export const stationName = (station: StationId, state: StationState): string =>
  `${STATION_WORDS[station]}: ${STATION_STATE_NAMES[state]}`;

/** The list the trace's stations sit in. */
export const STATIONS_LIST_NAME = "The forge's stations";

/** Each outcome's word, always shown beside its glyph. */
export const OUTCOME_WORDS: Readonly<Record<GlyphKind, string>> = {
  passed: 'Passed',
  rejected: 'Rejected by the judge',
  notJudged: 'Not judged',
  refused: 'Refused',
  failed: 'Failed',
  didNotPass: 'Did not pass',
};

/** An actor's slot label on its tile: "A1" to "A300". */
export const actorLabel = (index: number): string => `A${index + 1}`;

/** The forges a strip holds past the cells it draws. */
export const stripMore = (n: number): string => `+${n}`;

// ── The trace ───────────────────────────────────────────────────────────

/** The trace's name as a dialog: "mars_landing_site_score, forged tool 1". */
export const traceDialogName = (toolName: string, n: number): string => `${toolName}, forged tool ${n}`;

/** The tool's number in the header row: "Forged tool 5". */
export const forgedToolLabel = (n: number): string => `Forged tool ${n}`;

export const CLOSE_TRACE = 'Close the trace';

/** Copy link to this tool, in the header row, and what it says of the copy. */
export const COPY_LINK = {
  key: 'Copy link to this tool',
  copied: "Link copied. Anyone with it can open this tool's trace and replay the run.",
  failed: 'Could not copy. Select the link and copy it.',
  offline: 'You are offline',
} as const;

/** The look key's names, the page header's own. */
export const LOOK_KEY_NAMES = {
  toLight: 'Switch to light mode',
  toDark: 'Switch to dark mode',
} as const;

/** What happened to a forge, in one sentence, as far as the run's record says. */
export const RECORD_OUTCOME_SENTENCES: Readonly<Record<RecordOutcome, string>> = {
  passed: 'Passed. The judge approved it.',
  did_not_pass: "Did not pass. The run's record does not say where the forge stopped.",
};

/** Under the head of a forge that did not pass: the reason its run recorded, or that it recorded none. */
export const RECORDED_REASON = {
  heading: 'The reason the run recorded',
  limit: "The run's record keeps at most 240 characters of this reason.",
  none: 'The record gave no reason.',
} as const;

/** The one line of a closed station whose evidence the run did not record. */
export const NOT_RECORDED = {
  code: 'The code was not recorded for this run.',
  tests: 'The tests were not recorded for this run.',
} as const;

/** The same line on a forge of a run that keeps them, whose trace was too large or came once the run was full. */
export const NOT_KEPT = {
  code: "This run did not keep this tool's code.",
  tests: "This run did not keep this tool's tests.",
} as const;

/** A tool one department's report names and no forge of the run made, in a run that keeps each forge. */
export const UNFORGED = {
  passed: "Listed as passed in a department's report.",
  did_not_pass: "Listed as not passed in a department's report.",
  line: 'The run holds no forge of this tool.',
  station: "The run holds no forge of this tool, so there is no code, no test and no judge's word of it to show.",
} as const;

/** What Code, Tests and Judge say, opened on a forge whose run kept no trace of it. */
export const NO_TRACE_WORDS = {
  code: 'This run was saved without the code of its tools. A new run keeps the code as it ran.',
  tests: 'This run was saved without the tests of its tools. A new run keeps each test, the answer the agent expected and the answer the code gave.',
  judge: 'This run was saved without the judge\'s words. A new run keeps them.',
  /** On a forge that did not pass: the old record names no station. */
  unknown: 'Its record does not say whether the forge got this far.',
} as const;

/** What the same stations say of a forge whose trace the run did not keep: it was too large, or the run was full. */
export const traceNotKept = (bytes: number): string =>
  `This run kept only this forge's outcome and its reason. Its whole record was ${countWord(Math.ceil(bytes / 1024))} KB.`;

/** What happened to a forge, in one sentence, as its trace tells it. */
export function traceOutcomeSentence(trace: Pick<ForgeTraceView, 'outcome' | 'stage' | 'judge'>): string {
  switch (trace.outcome) {
    case 'approved':
      return trace.judge?.overruled === 'no'
        ? "Passed. The judge's own answer was no, but it marked the tool safe and correct, and those two checks decide."
        : RECORD_OUTCOME_SENTENCES.passed;
    case 'rejected':
      if (trace.judge?.overruled === 'yes') {
        return "Rejected. The judge's own answer was yes, but it did not mark the tool both safe and correct, and those two checks decide.";
      }
      if (trace.judge?.error === 'llm_call_failed') return "Not judged. The judge's call failed, so the tool was not used.";
      if (trace.judge?.error === 'reply_unparsable') return "Not judged. The judge's reply could not be read, so the tool was not used.";
      return 'Rejected by the judge.';
    case 'refused': return `Refused. ${stageSentence(trace.stage)}`;
    case 'failed': return `Failed. ${stageSentence(trace.stage)}`;
  }
}

/** Why a forge stopped at each stage of AgentOS's trace, in one plain sentence. */
const STAGE_SENTENCES: Readonly<Record<string, string>> = {
  guardrail_refused: 'A guardrail did not let this forge run.',
  schema_check: "The request did not match the forge's form.",
  shape_check: 'The request was incomplete.',
  name_refused: "The tool's name is not allowed.",
  description_missing: 'The request gave no description.',
  self_change_refused: 'This agent may not make tools of its own.',
  refused_before_approval: 'Forging was switched off for this agent.',
  engine_disabled: 'Forging is switched off.',
  orchestrator_refused: 'The host did not let this forge run.',
  permission_check_failed: 'The permission check broke.',
  human_denied: 'A person denied it.',
  approval_timed_out: 'Nobody approved it in time.',
  approval_failed: 'The approval request broke.',
  host_refused: 'Paracosm runs synchronous code only, and refuses any code that holds the word async or import.',
  sandbox_disabled: 'Running code is switched off.',
  allowlist_unknown: 'The code asked for a permission that does not exist.',
  effects_need_ceiling: 'The code asked to write or send something, and no limit was set for that.',
  capability_not_granted: 'The code asked for a permission it was not granted.',
  code_validation: 'The code failed its check before it ran.',
  compose_refused: 'The chain of tools was not allowed.',
  compose_needs_step_output: 'A step of the chain had no test answer to stand in for it.',
  caller_context_required: 'A step of the chain needed a permission the test did not carry.',
  executor_unavailable: 'The code runner could not start.',
  test_responses_refused: "The answers given for the tests' requests were not allowed.",
  judge_rejected: 'The judge did not approve it.',
  test_output_unserializable: "A test's answer could not be written down.",
  compose_refused_after_judge: 'The chain of tools was refused after the judge approved it.',
  step_cycle: 'The chain of tools loops back on itself.',
  removed_while_forging: 'The tool was removed while it was being made.',
  activation_failed: 'The tool could not be switched on.',
  registration_failed: 'The tool could not be added.',
  thrown: 'An error stopped the forge.',
};

/** The stage in one sentence; a stage this page does not know is named by its code. */
export const stageSentence = (stage: string): string =>
  STAGE_SENTENCES[stage] ?? `It stopped at a step this page does not know: ${stage}.`;

/** At the station where a forge stopped: why, in the forge's own words. */
export const STOP_WORDS = {
  refused: 'Why it was refused',
  failed: 'Why it failed',
  noText: 'The forge gave no reason of its own.',
} as const;

/** A size in words: "700 bytes", "8.8 KB", "80 KB". */
export function sizeWord(bytes: number): string {
  if (bytes < 1024) return `${countWord(bytes)} bytes`;
  const kb = bytes / 1024;
  return `${kb < 10 ? kb.toFixed(1) : countWord(Math.round(kb))} KB`;
}

/** How much of a long text was kept: "The first 4,096 characters were kept. The whole is 80 KB." */
export function keptOf(cut: { kept: number; bytes: number | null }): string {
  const kept = `The first ${countWord(cut.kept)} characters were kept.`;
  return cut.bytes === null ? kept : `${kept} The whole is ${sizeWord(cut.bytes)}.`;
}

/** Judge's one line on an approved forge, the confidence to two places: "Approved · confidence 0.98 out of 1". */
export const judgeApprovedLine = (confidence: number): string =>
  `Approved · confidence ${confidence.toFixed(2)} out of 1`;

/** Judge's one line on a rejected forge: "Rejected · confidence 0.41 out of 1", or the verdict alone where the judge gave no confidence. */
export const judgeRejectedLine = (confidence: number | null): string =>
  (confidence === null ? 'Rejected' : `Rejected · confidence ${confidence.toFixed(2)} out of 1`);

/** Judge's one line where its two deciding checks went against its own closing answer: "Its own answer was no · confidence 0.90 out of 1". */
export const judgeOverruledLine = (answer: 'yes' | 'no', confidence: number | null): string =>
  `Its own answer was ${answer}${confidence === null ? '' : ` · confidence ${confidence.toFixed(2)} out of 1`}`;

/** Judge's one line on a forge the judge gave no verdict on. */
export const JUDGE_NO_VERDICT = 'The judge gave no verdict.';

/** Added's one line on an approved forge: "Used 3 times", "Used 1 time". */
export const usedTimes = (n: number): string => (n === 1 ? 'Used 1 time' : `Used ${n} times`);

// ── The stations, opened ─────────────────────────────────────────────────

/** The key at the line's head: its label, and its name for a screen reader. */
export const OPEN_ALL = {
  open: 'Open all',
  close: 'Close all',
  openName: 'Open all stations',
  closeName: 'Close all stations',
} as const;

/** The actor a tool was forged under, by its tile's label and name: "A1 Aria Chen, The Visionary · engineering · turn 1 · for “Landfall”". */
export function actorLine(parts: {
  label: string; name: string; archetype: string; department: string; turn: number; eventTitle: string;
}): string {
  const who = parts.archetype ? `${parts.label} ${parts.name}, ${parts.archetype}` : `${parts.label} ${parts.name}`;
  return [
    who,
    parts.department,
    `turn ${parts.turn}`,
    parts.eventTitle ? `for “${parts.eventTitle}”` : '',
  ].filter(Boolean).join(' · ');
}

/** The link from Request to the event the tool was made for. */
export const goToEvent = (eventTitle: string): string => `Go to the event: ${eventTitle}`;

/** Request: why the agent made the tool, what it does and its declared fields. */
export const REQUEST_WORDS = {
  whyMade: 'Why it was made',
  whatItDoes: 'What it does',
  fields: 'What it takes and gives',
  inputFields: 'Input fields',
  outputFields: 'Output fields',
  columns: ['Field', 'Type', 'Required', 'Description'],
  rawJson: 'Raw JSON',
  noInputFields: 'This tool declares no input fields.',
  noOutputFields: 'This tool declares no output fields.',
  /** A field the record names with no schema to give its type. */
  notRecorded: 'Not recorded',
  yes: 'Yes',
  no: 'No',
} as const;

/** Judge: the verdict's confidence, the judge's own words and its four checks. */
export const JUDGE_WORDS = {
  heading: 'What the judge said',
  notice: "A model's review of this code, not a security audit. Check before reuse.",
  meterName: "The judge's confidence",
  wordsNotRecorded: "The judge's words were not recorded for this run.",
  noWords: 'The judge gave no words of its own.',
  checksName: "The judge's checks",
  llm_call_failed: "The judge's call failed, so nothing was said about the code.",
  reply_unparsable: "The judge's reply could not be read, so nothing is known of what it said about the code.",
} as const;

/** Who judged: the model the run asked for. */
export const judgedBy = (model: string): string => `Reviewed by the judge · model asked for: ${model}`;

/** Each check's name. */
export const CHECK_NAMES: Readonly<Record<JudgeCheck['id'], string>> = {
  safe: 'Safe',
  correct: 'Correct',
  repeatable: 'Repeatable',
  finishes: 'Finishes',
};

/** A check's answer. The judge says yes or no on the first two, and what is likely on the other two. */
export function checkAnswer(check: Pick<JudgeCheck, 'id' | 'passed'>): 'Yes' | 'No' | 'Likely' | 'Unlikely' | 'Not stated' {
  if (check.passed === null) return 'Not stated';
  const stated = check.id === 'safe' || check.id === 'correct';
  return check.passed ? (stated ? 'Yes' : 'Likely') : (stated ? 'No' : 'Unlikely');
}

/** The tests the judge named as failed, by the judge's own count. */
export const failedTestsLine = (numbers: readonly number[]): string =>
  `Tests the judge marked failed: ${numbers.join(', ')} (its own numbering)`;

/** Code: the code as it ran, its keys and where it ran. */
export const CODE_WORDS = {
  copy: 'Copy code',
  copied: 'Copied',
  copyFailed: 'Could not copy. Select the code and copy it.',
  wrap: 'Wrap lines',
  /** Under code whose own lines were too long to read (codeLayout.ts). */
  laidOut: 'The agent wrote this on longer lines. It is laid out here to read, and Copy code copies it as it ran.',
  neverRan: 'This code never ran. The forge stopped before the tests.',
  /** Each test ended before the code was handed to its runner: it does not parse. */
  neverRead: 'This code never ran. Each test stopped on an error in how it is written.',
  notIsolated: "Ran in the server's own process, without isolation.",
  grantedNothing: 'Granted to the code: nothing beyond its inputs.',
  chains: 'This tool chains other tools. It has no code of its own.',
  stepsCut: 'Its steps were too long to keep.',
  unreadable: 'This code could not be shown. The raw record below holds it.',
} as const;

/** The runner paracosm hands AgentOS (forged-code-executor.ts), by the engine it is. */
const RUNNER_NAMES: Readonly<Record<string, string>> = { 'paracosm-quickjs-wasm': 'QuickJS', quickjs: 'QuickJS' };

/** Where the code ran: "Ran isolated in QuickJS." */
export const ranIn = (runner: { name: string; isolates: boolean }): string =>
  (runner.isolates ? `Ran isolated in ${RUNNER_NAMES[runner.name] ?? runner.name}.` : CODE_WORDS.notIsolated);

/** What the code was granted, by the names it asked for. */
export const grantedTo = (names: readonly string[]): string =>
  (names.length === 0 ? CODE_WORDS.grantedNothing : `Granted to the code: ${names.join(', ')}.`);

/** Code's one line while closed: "24 lines, ran isolated in QuickJS". */
export function codeLine(lines: number, runner: { name: string; isolates: boolean } | null): string {
  const long = counted(lines, 'line', 'lines');
  return runner?.isolates ? `${long}, ran isolated in ${RUNNER_NAMES[runner.name] ?? runner.name}` : long;
}

/** Code's one line on a tool that chains others: "A chain of 2 steps", with no count where its steps were cut. */
export const chainLine = (steps: number | null): string =>
  (steps === null ? 'A chain of other tools' : `A chain of ${counted(steps, 'step', 'steps')}`);

/** The code box's name for a screen reader. */
export const codeBoxName = (tool: string, lines: number): string => `Code of ${tool}, ${counted(lines, 'line', 'lines')}`;

/** The line a copy of the code starts with. */
export const writtenBy = (model: string | null): string =>
  `// Written by an AI model during a Paracosm run${model ? `; model asked for: ${model}` : ''}. Reviewed by a model, not audited. Check before reuse.`;

/** Tests: the table, each result's word and what the answers mean. */
export const TESTS_WORDS = {
  columns: ['Test', 'Input', 'Expected', 'Got', 'Result'],
  noExpected: 'None given',
  noInput: 'None',
  nothing: 'Nothing',
  /** In place of a field the agent expected and the answer left out. */
  notGiven: 'not given',
  /** Under the sentence on a passed tool whose answers differ: what the judge asks of a test. */
  guessed: 'The agent wrote these tests, and its expected answers, before the code ran. A different answer does not fail a tool: the judge asks that every test runs and gives back the declared fields.',
  sameAgent: 'The same agent wrote the code, the tests and the expected answers.',
  /** On a tool that chains others, which has no code of its own. */
  sameAgentChain: 'The same agent chose the steps, and wrote the tests and the expected answers.',
  none: 'The request held no tests.',
} as const;

export const TEST_RESULT_WORDS: Readonly<Record<TestResult, string>> = {
  matched: 'Matched',
  different: 'Different',
  ran: 'Ran',
  threw: 'Error',
  notRun: 'Did not run',
};

/** The table's name for a screen reader. */
export const testsTableName = (tool: string): string => `The tests of ${tool}`;

/** How the tests went, in one sentence: "3 of 4 tests gave the answer the agent expected." */
export function testsSentence(tests: readonly TracedTest[]): string {
  const all = tests.length;
  if (all === 0) return TESTS_WORDS.none;
  const count = (result: TestResult) => tests.filter((test) => test.result === result).length;
  const [threw, different, matched, notRun] = [count('threw'), count('different'), count('matched'), count('notRun')];
  if (notRun === all) return all === 1 ? 'The test did not run.' : 'No test ran.';
  if (threw > 0) return all === 1 ? 'The test ended with an error.' : `${threw} of ${all} tests ended with an error.`;
  if (different > 0) {
    return all === 1 ? 'The test ran and gave another answer than the agent expected.'
      : `${matched} of ${all} tests gave the answer the agent expected.`;
  }
  if (matched === all) return all === 1 ? 'The test gave the answer the agent expected.' : `${all} of ${all} tests gave the answer the agent expected.`;
  return all === 1 ? 'The test ran.' : `${all} of ${all} tests ran.`;
}

/** The tests past the ones a trace keeps: "2 more tests were not kept." */
export const testsLeftOut = (n: number): string => (n === 1 ? '1 more test was not kept.' : `${countWord(n)} more tests were not kept.`);

/** "The judge's confidence: 0.98 out of 1", the confidence to two places. */
export const judgeConfidence = (confidence: number): string =>
  `The judge's confidence: ${confidence.toFixed(2)} out of 1`;

/** Added: each history row with the output its run recorded, a forge's own from its first test. */
export const ADDED_WORDS = {
  output: 'Output the run recorded',
  firstTest: 'What its first test gave',
  firstTestNothing: 'Its first test gave no answer.',
  testNotRecorded: "This forge's test was not recorded.",
  notUsed: 'Not used after it was forged.',
} as const;

/** One row of a tool's history: "Turn 1 · engineering · “Landfall”". */
export function historyRowLine(turn: number, department: string, eventTitle: string): string {
  return [`Turn ${turn}`, department, eventTitle ? `“${eventTitle}”` : ''].filter(Boolean).join(' · ');
}

// ── Record ──────────────────────────────────────────────────────────────

/** Record, the key at the line's foot, and what it opens on a run with no trace. */
export const RECORD_WORDS = {
  key: 'Record',
  rawRecord: 'The raw record',
  copy: 'Copy record',
  copied: 'Copied',
  copyFailed: 'Could not copy. Select the record and copy it.',
  download: 'Download JSON',
  downloadFailed: 'Could not download. Try again, or use Copy record.',
  showInEventLog: 'Show in Event Log',
  unreadable: 'This record could not be shown.',
} as const;

/** The file Download JSON saves: "mars_landing_site_score-trace.json". */
export const recordFileName = (toolName: string): string => `${toolName}-trace.json`;

// ── Attempts ────────────────────────────────────────────────────────────

/** The keys either side of the attempt line. */
export const ATTEMPT_WORDS = {
  previous: 'Previous attempt',
  next: 'Next attempt',
} as const;

/** The attempt line on the latest attempt: "2 of 2". */
export const attemptCount = (n: number, total: number): string => `${n} of ${total}`;

/** The attempt line on an earlier attempt, and its name on every attempt: "Attempt 1 of 2". */
export const attemptOfTotal = (n: number, total: number): string => `Attempt ${n} of ${total}`;

/** Another attempt's row where it leaves the line: "Attempt 1 · Did not pass". */
export const attemptRow = (n: number, outcome: string): string => `Attempt ${n} · ${outcome}`;

// ── The forged toolbox ──────────────────────────────────────────────────

/** A count as the toolbox writes it: "3,612". */
export const countWord = (n: number): string => n.toLocaleString('en-US');

/** A count with its noun, the noun in the singular for one: "1 tool", "12 tools". */
const counted = (n: number, one: string, many: string): string => `${countWord(n)} ${n === 1 ? one : many}`;

/** The toolbox's title, the forge view's one run of capitals. */
export const TOOLBOX_TITLE = 'FORGED TOOLBOX';

/** The toolbox's name as a dialog: "Forged toolbox, 12 tools". */
export const toolboxDialogName = (tools: number): string => `Forged toolbox, ${counted(tools, 'tool', 'tools')}`;

/** The key the Viz tab's FORGE mode shows beside its mode pills: "Forged toolbox · 286". */
export const vizToolboxKey = (tools: number): string => `Forged toolbox · ${countWord(tools)}`;

export const CLOSE_TOOLBOX = 'Close the toolbox';

/**
 * The count line, on the run's record: "12 tools from 13 forges (1 re-forge)
 * · 9 passed · 4 did not pass". The outcomes count forges and add up to
 * them; the bracket shows only when a tool was forged more than once; an
 * outcome with no forge is left out; a run of more than two actors ends
 * "· 24 actors".
 */
export function toolboxCountLine(
  counts: { tools: number; forges: number; reforges: number; passed: number; didNotPass: number },
  actors: number,
): string {
  const reforged = counts.reforges > 0 ? ` (${counted(counts.reforges, 're-forge', 're-forges')})` : '';
  return [
    `${counted(counts.tools, 'tool', 'tools')} from ${counted(counts.forges, 'forge', 'forges')}${reforged}`,
    counts.passed > 0 ? `${countWord(counts.passed)} passed` : '',
    counts.didNotPass > 0 ? `${countWord(counts.didNotPass)} did not pass` : '',
    actors > 2 ? `${countWord(actors)} actors` : '',
  ].filter(Boolean).join(' · ');
}

/** The filter: its name, the word before the menu's choice, and each choice's word. */
export const SHOW_WORDS = {
  name: 'Show',
  menuLead: 'Show:',
  all: 'All',
  passed: OUTCOME_WORDS.passed,
  did_not_pass: OUTCOME_WORDS.didNotPass,
} as const;

/** Find a tool: its label, its placeholder and its clear keys. */
export const FIND_WORDS = {
  label: 'Find a tool',
  placeholder: 'Tool name…',
  clear: 'Clear',
  clearName: 'Clear the search',
} as const;

/** What the list says when it holds no row. */
export const TOOLBOX_EMPTY = {
  noTools: 'No department forged a tool in this run.',
  everyToolPassed: 'Every tool in this run passed.',
} as const;

/** A search that matches no tool: "No tool matches “zzz”." */
export const noToolMatches = (query: string): string => `No tool matches “${query}”.`;

export const EXPORT_JSON = 'Export JSON';

/** The file Export JSON saves. */
export const TOOLBOX_FILE_NAME = 'paracosm-toolbox.json';

/**
 * A row's meta line after its actor: "engineering · turn 1 · used 1 time ·
 * 1 re-forge". The uses show on a tool that was added, the re-forges on a
 * tool forged more than once.
 */
export function toolMetaLine(parts: { department: string; turn: number; uses: number | null; reforges: number }): string {
  return [
    parts.department,
    `turn ${parts.turn}`,
    parts.uses === null ? '' : `used ${counted(parts.uses, 'time', 'times')}`,
    parts.reforges > 0 ? counted(parts.reforges, 're-forge', 're-forges') : '',
  ].filter(Boolean).join(' · ');
}

/** The other actors that forged a tool of this name: "Same name: A2, A9", and past three, "Same name in 5 other actors". */
export function sameName(labels: string[]): string {
  return labels.length > 3 ? `Same name in ${countWord(labels.length)} other actors` : `Same name: ${labels.join(', ')}`;
}

/**
 * A row's name for a screen reader: "mars_landing_site_score, Passed, made
 * by A1 Aria Chen", and on a tool forged again, ", forged 2 times".
 */
export function toolRowName(parts: { name: string; outcome: string; actorLabel: string; actorName: string; forges: number }): string {
  const made = `${parts.name}, ${parts.outcome}, made by ${parts.actorLabel} ${parts.actorName}`;
  return parts.forges > 1 ? `${made}, forged ${countWord(parts.forges)} times` : made;
}

// ── The toolbox's groups ────────────────────────────────────────────────

/** Group, the menu that folds the rows: its name, and each grouping's word. */
export const GROUP_WORDS = {
  name: 'Group',
  actor: 'Actor',
  department: 'Department',
  none: 'None',
} as const;

/** The Group key's label: "Group: Actor". */
export const groupKeyLabel = (group: 'actor' | 'department' | 'none'): string => `Group: ${GROUP_WORDS[group]}`;

/** The key that opens or closes every fold. */
export const OPEN_ALL_GROUPS = {
  open: 'Open all groups',
  close: 'Close all groups',
} as const;

/** An actor's fold head: its name and archetype, "Ines Duarte · The Strategist". */
export const actorFoldTitle = (name: string, archetype: string): string => (archetype ? `${name} · ${archetype}` : name);

/**
 * A fold head's count line, its outcomes as the toolbox's count line has
 * them: "14 tools from 16 forges · 13 passed · 3 did not pass". An outcome
 * with no forge is left out.
 */
export function foldCountLine(counts: { tools: number; forges: number; passed: number; didNotPass: number }): string {
  return [
    `${counted(counts.tools, 'tool', 'tools')} from ${counted(counts.forges, 'forge', 'forges')}`,
    counts.passed > 0 ? `${countWord(counts.passed)} passed` : '',
    counts.didNotPass > 0 ? `${countWord(counts.didNotPass)} did not pass` : '',
  ].filter(Boolean).join(' · ');
}

/** An actor that forged no tool: its fold head's words. */
export const NO_TOOLS = 'No tools';

/** An actor whose reports cannot be read: "A7's tools could not be read." */
export const actorToolsUnreadable = (label: string): string => `${label}'s tools could not be read.`;

/** An actor whose registry is full: "50 tools: the most one actor's registry holds". */
export const registryFull = (limit: number): string => `${countWord(limit)} tools: the most one actor's registry holds`;

/**
 * An actor's fold head as a screen reader names it: "A7 Ines Duarte, The
 * Strategist, 14 tools, 2 did not pass".
 */
export function actorFoldName(parts: {
  label: string; name: string; archetype: string;
  tools: number; didNotPass: number; unreadable: boolean;
}): string {
  const who = [`${parts.label} ${parts.name}`, parts.archetype].filter(Boolean);
  if (parts.unreadable) return [...who, actorToolsUnreadable(parts.label)].join(', ');
  if (parts.tools === 0) return [...who, NO_TOOLS].join(', ');
  return [
    ...who,
    counted(parts.tools, 'tool', 'tools'),
    parts.didNotPass > 0 ? `${countWord(parts.didNotPass)} did not pass` : '',
  ].filter(Boolean).join(', ');
}

/** A department's fold head as a screen reader names it: "engineering, 58 tools, 12 did not pass". */
export function departmentFoldName(name: string, counts: { tools: number; didNotPass: number }): string {
  return [
    name,
    counted(counts.tools, 'tool', 'tools'),
    counts.didNotPass > 0 ? `${countWord(counts.didNotPass)} did not pass` : '',
  ].filter(Boolean).join(', ');
}

/** What Export JSON says while it writes a large file, and when it fails. */
export const exportingTools = (tools: number): string => `Exporting ${countWord(tools)} tools…`;
export const EXPORT_FAILED = 'Could not export. Try again.';

// ── The actor picker ────────────────────────────────────────────────────

/** The actor picker's words: its name as a dialog, its search, its keys and its states. */
export const ACTOR_PICKER_WORDS = {
  dialogName: 'Choose actors',
  listName: 'Actors',
  findLabel: 'Find an actor',
  findPlaceholder: 'Name, archetype or A-number…',
  clearSearchName: 'Clear the actor search',
  sortName: 'Sort',
  sortLead: 'Sort:',
  selectShown: 'Select shown',
  clear: 'Clear',
  done: 'Done',
  showAll: 'Show all',
  waiting: 'Waiting to start',
  unreadable: 'The actors could not be read.',
} as const;

/** Each of the picker's sorts, as its menu names it after "Sort:". */
export const SORT_WORDS = {
  run: 'Run order',
  tools: 'Most tools',
  didNotPass: 'Most forges that did not pass',
} as const;

/** The toolbox's Actors key: "Actors: All 24", or "Actors: 4 of 24" while some actors are chosen. */
export const actorsKeyLabel = (picked: number | null, actors: number): string =>
  (picked === null ? `Actors: All ${countWord(actors)}` : `Actors: ${countWord(picked)} of ${countWord(actors)}`);

/** How many actors the toolbox shows: "Showing 4 of 24 actors". */
export const showingActors = (picked: number, actors: number): string => `Showing ${countWord(picked)} of ${countWord(actors)} actors`;

/**
 * The count line while some actors are chosen: "Showing 4 of 24 actors ·
 * 50 tools from 59 forges (9 re-forges) · 47 passed · 12 did not pass",
 * counting the chosen actors' tools and forges.
 */
export function chosenCountLine(
  picked: number,
  actors: number,
  counts: { tools: number; forges: number; reforges: number; passed: number; didNotPass: number },
): string {
  return `${showingActors(picked, actors)} · ${toolboxCountLine(counts, 0)}`;
}

/** An actor's counts in the picker: "14 tools · 2 did not pass", the second part left out when every forge passed. */
export function pickerCounts(counts: { tools: number; didNotPass: number }): string {
  if (counts.tools === 0) return NO_TOOLS;
  return [
    counted(counts.tools, 'tool', 'tools'),
    counts.didNotPass > 0 ? `${countWord(counts.didNotPass)} did not pass` : '',
  ].filter(Boolean).join(' · ');
}

/** A search that matches no actor: "No actor matches “zzz”." */
export const noActorMatches = (query: string): string => `No actor matches “${query}”.`;
