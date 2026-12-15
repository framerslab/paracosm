/**
 * Replies a stub model writes for each compile and turn step, read from the
 * request alone, each one JSON (or prose) the step's own check takes.
 *
 * - Each code hook (by the first line of its system block): a small working
 *   function, the sources tests/engine/compiler/helpers/stub-model-compile.ts
 *   uses.
 * - The milestones: a founding and a legacy event titled
 *   {@link FOUNDING_TITLE} and {@link LEGACY_TITLE}, naming the departments
 *   the prompt lists.
 * - The Event Director's instructions: prose naming every department the
 *   prompt lists.
 * - The commander's opening: an acknowledgement.
 * - The promotions: the first candidate the prompt lists for each
 *   department.
 * - A department: a report in the department's own name.
 * - A decision: Aria Chen's recorded reply for the event's title when
 *   tests/fixtures/mars-live-decisions-2026-11.json holds one, else her
 *   "Legacy Assessment" reply taking `option_a`.
 * - A reaction batch: one reaction for each person it names.
 *
 * Anything else gets `{}` and is recorded in `unrecognized`.
 */
import type { StubRequest } from './stub-openai-transport.js';
import { decisionTitleOf, reactionReply, recordedAriaReply } from './stub-model-mars-run.js';

/** The founding milestone's title in a scenario the stub compiled. */
export const FOUNDING_TITLE = 'First Dive Under the Shelf';
/** The legacy milestone's title in a scenario the stub compiled. */
export const LEGACY_TITLE = 'Station Review';

/** A working function for each code hook, by the first line of its system block. */
const WORKING_HOOKS: ReadonlyArray<readonly [mark: string, source: string]> = [
  ['You are generating a between-turn progression hook', '(ctx) => {}'],
  ['You are generating a department prompt hook', "(ctx) => ['Scores held: ' + Object.keys(ctx.state.metrics).join(', ')]"],
  [
    'You are generating a timeline fingerprint hook',
    "(finalState) => { const held = Object.keys(finalState.metrics).length; const breadth = held > 2 ? 'broad' : 'narrow'; return { breadth, summary: breadth + ' (' + held + ' scores held)' }; }",
  ],
  ['You are generating a politics hook', '(category, outcome) => null'],
  ['You are generating a reaction context hook', "(colonist, ctx) => 'Steady after the last turn.'"],
];

/** What the stub answered, step by step. */
export interface StepLog {
  /** The kind of each step answered, in order: `compile:milestones`, `promotions`, `decision:<title>`, ... */
  kinds: string[];
  /** The first 200 characters of each request no step matched. */
  unrecognized: string[];
}

export function newStepLog(): StepLog {
  return { kinds: [], unrecognized: [] };
}

function milestone(title: string, category: string, departments: readonly string[]) {
  return {
    title,
    description: `The crew faces the ${title.toLowerCase()}.`,
    options: [
      { id: 'option_a', label: 'Hold the line', description: 'Keep to the tested plan.', isRisky: false },
      { id: 'option_b', label: 'Push deeper', description: 'Take the faster, riskier route.', isRisky: true },
    ],
    riskyOptionId: 'option_b',
    riskSuccessProbability: 0.5,
    category,
    researchKeywords: ['saturation diving'],
    relevantDepartments: departments.slice(0, 2),
    turnSummary: `${title}.`,
  };
}

/** The milestones reply, for the departments the milestone prompt lists ("DEPARTMENTS: a, b"). */
function milestonesReply(system: string): string {
  const departments = (/^DEPARTMENTS: (.+)$/m.exec(system)?.[1] ?? '').split(',').map(d => d.trim()).filter(Boolean);
  return JSON.stringify({
    founding: milestone(FOUNDING_TITLE, 'infrastructure', departments),
    legacy: milestone(LEGACY_TITLE, 'political', departments),
  });
}

/** The director's instructions, naming each department its prompt lists ("- id: label (role)"). */
function directorReply(system: string): string {
  const departments = [...system.matchAll(/^- ([^:\s]+): /gm)].map(m => m[1]);
  return 'You are the Event Director. Each turn, read the state and write one to three events, '
    + 'each with two or three options of which one is risky, grounded in real science. '
    + `Escalate from the last decision. Name the departments an event concerns from this list only: ${departments.join(', ')}. `
    + 'Return JSON with title, description, options, riskyOptionId, riskSuccessProbability, category, researchKeywords, relevantDepartments and turnSummary.';
}

/** The promotions reply: the first candidate listed under each department of the prompt. */
function promotionsReply(prompt: string): string | null {
  if (!prompt.includes('Return JSON: {"promotions"')) return null;
  const promotions: Array<Record<string, string>> = [];
  for (const section of prompt.split(/^## /m).slice(1)) {
    const dept = /\(department id "([^"]+)"\)/.exec(section)?.[1];
    const candidate = /^- .+? \(([^)\s]+)\), age/m.exec(section)?.[1];
    if (dept && candidate) promotions.push({ agentId: candidate, department: dept, role: 'Head', reason: 'Steady under pressure.' });
  }
  return JSON.stringify({ promotions });
}

/** A department's report in its own name, when the system text is a department's. */
function departmentReply(system: string): string | null {
  if (!system.includes('REPORT FORMAT:')) return null;
  const dept = /"department": "([^"]+)"/.exec(system)?.[1];
  if (!dept) return null;
  return JSON.stringify({
    department: dept,
    summary: `${dept} holds steady; the people and the systems are within limits this turn.`,
    risks: [{ severity: 'medium', description: 'Fatigue on the outer seals.' }],
    opportunities: [{ impact: 'low', description: 'A calmer window opens next week.' }],
    recommendedActions: ['Inspect the seals before the next shift.'],
    confidence: 0.8,
  });
}

/** The reply to one request, recorded in `log`. */
export function stepReply(request: StubRequest, log: StepLog): string {
  const note = (kind: string, text: string) => { log.kinds.push(kind); return text; };
  if (request.system.includes('You are generating milestone events')) return note('compile:milestones', milestonesReply(request.system));
  if (request.system.includes('You are generating system instructions for an Event Director')) return note('compile:director', directorReply(request.system));
  const hook = WORKING_HOOKS.find(([mark]) => request.system.includes(mark));
  if (hook) return note(`compile:${hook[0].replace('You are generating a ', '')}`, hook[1]);
  const reaction = reactionReply(request.lastUser);
  if (reaction) return note('reactions', reaction.reply);
  const title = decisionTitleOf(request.lastUser);
  if (title !== null) {
    const recorded = recordedAriaReply(title);
    const legacy = recordedAriaReply('Legacy Assessment');
    if (!legacy) throw new Error('tests/fixtures/mars-live-decisions-2026-11.json holds the recorded "Legacy Assessment" reply');
    return note(`decision:${title}`, JSON.stringify(recorded ?? { ...legacy, selectedOptionId: 'option_a' }));
  }
  const promotions = promotionsReply(request.lastUser);
  if (promotions) return note('promotions', promotions);
  if (request.lastUser.includes('You receive department reports and make strategic decisions')) {
    return note('commander:opening', 'Acknowledged. I will choose an option for every event and say why.');
  }
  const report = departmentReply(request.system);
  if (report) return note('department', report);
  log.unrecognized.push((request.lastUser || request.system).slice(0, 200));
  return '{}';
}
