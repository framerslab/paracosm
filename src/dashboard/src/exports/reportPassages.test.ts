/** The downloaded report in words, on the hosted demo's example run: the page's order, and every turn whole. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { headline, reason, turnFindings } from '../components/result/resultWords';
import { readRunResult, storyFigure } from '../components/result/runResult';
import type { RunResultReading } from '../components/result/useRunResult';
import { computeGameState } from '../hooks/useGameState';
import type { ScenarioHeaderMetric } from '../hooks/useScenario';
import type { SimEvent } from '../hooks/useSSE';
import { reportPassages, type ReportContent } from './reportPassages';

const frames = gunzipSync(readFileSync(new URL('../../../../tests-e2e/fixtures/example-run.jsonl.gz', import.meta.url)))
  .toString('utf8').trim().split('\n').map(line => JSON.parse(line) as [string, Record<string, unknown>]);
const events = frames.flatMap(([event, data]): SimEvent[] =>
  event === 'sim' ? [data as unknown as SimEvent] : event === 'status' ? [{ type: 'status', leader: '', data } as unknown as SimEvent] : []);
const verdict = frames.find(([event]) => event === 'verdict')![1];
const headers: ScenarioHeaderMetric[] = [
  { id: 'population', format: 'number', label: 'Population', unit: '', initial: 100 },
  { id: 'morale', format: 'percent', label: 'Morale', unit: '%', max: 1, initial: 0.85 },
  { id: 'foodMonthsReserve', format: 'number', label: 'Food Reserve', unit: 'months', initial: 18 },
];
const nouns = { settlement: 'colony', people: 'colonists' };
const result = readRunResult({ state: computeGameState(events, true), headers, measures: headers, verdict });
const figure = storyFigure(result, 1);
const reading: RunResultReading = {
  result, state: { kind: 'judged', winner: 1 }, figure, nouns,
  title: headline(result, { kind: 'judged', winner: 1 }, figure, nouns), why: reason(result, { kind: 'judged', winner: 1 }, figure, nouns),
  turns: turnFindings(result, figure, nouns), timeOf: turn => String(2035 + 8 * (turn - 1)),
};
const content: ReportContent = {
  reading, title: reading.title, why: reading.why, notes: [], authored: [false, false], verdict, judged: verdict, cohort: false,
  fates: [{ agentId: 'a', name: 'Amara Osei', role: 'Senior Hydroponics Specialist', department: 'agriculture', died: [6, null] }],
  rosters: true,
  said: (side, turn) => (side === 0 && turn === 2 ? [{ agentId: 'l', name: 'Liam Kowalski', role: 'Junior Hydroponics Specialist', mood: 'anxious', quote: 'Great.' }] : []),
  tools: ['1. radiation_risk, Dietrich Voss, medical, turn 1. Passed.'], sources: ['[1] Perchlorate in the soil, https://example.org/a'], figures: [],
  details: [['Scenario', 'Mars Genesis'], ['Turns', '6']],
  sourceNumber: address => (address ? 1 : 0),
};
const plain = (text: string) => text.replace(/\u00a0/g, ' ');

test('the parts stand in the page’s order, each turn under its own finding', () => {
  const headings = reportPassages(content).filter(passage => passage.heading).map(passage => passage.heading);
  assert.deepEqual(headings, [
    'Dietrich Voss wins with more than twice the food', 'The judge’s scores, out of 10', 'The judge’s reasons', 'Who led, turn by turn',
    'Turn 1, 2035: one crisis, two plans', 'Turn 2, 2043: both plans fail', 'Turn 3, 2051: Dietrich Voss has more than twice the food',
    'Turn 4, 2059: both lose colonists', 'Turn 5, 2067: Aria Chen gains and still falls back', 'Turn 6, 2075: the run ends',
    'People', 'Tools', 'Sources', 'Details',
  ]);
});

test('the page’s notes stand under the result, and a run that went on from another holds nothing of that one’s judge', () => {
  const notes = ['The run it went on from was judged: Dietrich Voss won.', 'Fiction. Not medical advice.'];
  const passages = reportPassages({ ...content, title: 'Dietrich Voss’s colony, run again', notes, verdict: null, judged: null });
  assert.deepEqual(passages.slice(2, 4).map(passage => [passage.text, passage.authored]), notes.map(note => [note, false]));
  assert.ok(!passages.some(passage => /judge’s/i.test(passage.heading)), 'no scores and no reasons');
  const { headline: judgesOwn, summary } = verdict as { headline: string; summary: string };
  for (const theirs of [judgesOwn, summary]) assert.ok(!passages.some(passage => passage.text.includes(theirs)), theirs);
});

test('a turn holds both leaders’ crises, choices, reasons and reports, each under its author’s mark', () => {
  const passages = reportPassages(content);
  const at = passages.findIndex(passage => passage.heading.startsWith('Turn 2'));
  const turn = passages.slice(at + 1, passages.findIndex(passage => passage.heading.startsWith('Turn 3')));
  const said = turn.map(passage => plain(passage.text));
  assert.equal(said[0], 'Aria Chen’s costs 7 months of food and 12 points of morale. Dietrich Voss’s costs 8 points of morale.');
  assert.ok(said.includes('Aria Chen. Risky choice, it failed. Food falls from 21 to 17 months. 38 alive, 1 died, 9 born.'), said.join('\n'));
  assert.ok(said.some(text => text.startsWith('Perchlorate in the Water Loop: Quiet Poison')), 'the crisis has its whole title');
  assert.ok(said.some(text => /^[A-Z][a-z]+: .+ \[1\]$/.test(text)), 'a department’s report ends with its sources’ numbers');
  assert.ok(said.includes('Liam Kowalski, Junior Hydroponics Specialist: “Great.”'));
  // The rule's own sentences are nobody's; the judge's, the people's and the reports' are a model's.
  assert.equal(turn[0].authored, false);
  assert.equal(turn.find(passage => passage.text.startsWith('Liam Kowalski'))!.authored, true);
});

test('a larger run opens on the judge’s summary, as its page does, and says it once', () => {
  const verdict = { mode: 'cohort', summary: 'Mira kept the most people.', rankings: [{ rank: 1, actorName: 'Mira Sol', rationale: 'Steady food.' }] };
  const passages = reportPassages({ ...content, cohort: true, title: 'Mira Sol comes first of 3', why: ['A typical colony ended with 38 colonists.'], verdict, judged: null });
  assert.deepEqual(passages.slice(0, 4).map(one => [one.heading || one.text, one.authored]), [
    ['Mira Sol comes first of 3', false], ['Mira kept the most people.', true], ['The judge’s reasons', false], ['1. Mira Sol. Steady food.', true],
  ]);
  assert.equal(passages.filter(one => one.text.includes('Mira kept')).length, 1);
});

test('a leader who stopped earlier has no line at the turns after it', () => {
  const [first, second, ...rest] = result.turns;
  const none = { plans: [], people: undefined, born: 0, died: 0 };
  const cut = { ...result, finished: [6, 1] as const, turns: [first, { ...second, sides: [second.sides[0], none] as const }, ...rest] };
  const passages = reportPassages({ ...content, reading: { ...reading, result: cut, figure: null } });
  const at = passages.findIndex(passage => passage.heading.startsWith('Turn 2'));
  const turn = passages.slice(at + 1, passages.findIndex(passage => passage.heading.startsWith('Turn 3'))).map(passage => passage.text);
  assert.ok(turn.some(text => text.startsWith('Aria Chen. ')));
  assert.ok(!turn.some(text => /^Dietrich Voss\.?$/.test(text.trim())), turn.join('\n'));
});

test('the figures, the people and the details read as lines of their own', () => {
  const lines = reportPassages(content).map(passage => plain(passage.text));
  assert.ok(lines.includes('Survival: Aria Chen 5.6, Dietrich Voss 8.7.'), lines.filter(line => line.startsWith('Survival')).join());
  assert.ok(lines.some(line => line.startsWith('Months of food: Aria Chen 21 months, 17 months')));
  assert.ok(lines.includes('Amara Osei, Senior Hydroponics Specialist, Agriculture: died at turn 6 under Aria Chen, alive under Dietrich Voss.'));
  assert.ok(lines.includes('Scenario: Mars Genesis'));
  // No letter stands for a leader anywhere.
  assert.ok(!lines.some(line => /\bLeader [AB]\b/.test(line)));
});
