/**
 * Chat's reading of a run, checked against the example run's own record
 * (src/landing/chat-example-run.json), the figures the design round's
 * feature list states for it, and two runs whose events hold less than a
 * whole run does.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildChatColony, departmentsOf, findPeople, firstName, livedLine, questionsFor, runSpan, shortTitle, startersOf, turnTag,
  type ChatSourceEvent,
} from './chatRun.js';
import { headLine, mapLine, rowLine, rowName, runLine, starterLine } from './chatWords.js';

const record = JSON.parse(
  readFileSync(new URL('../../landing/chat-example-run.json', import.meta.url), 'utf-8'),
) as { scenario: string; leaders: Array<{ name: string; archetype: string }>; events: Array<ChatSourceEvent & { leader: string }> };

const colonyOf = (leader: string) => buildChatColony(
  leader,
  record.leaders.find(l => l.name === leader)!.archetype,
  record.events.filter(event => event.leader === leader),
);
const aria = colonyOf('Aria Chen');
const voss = colonyOf('Dietrich Voss');
const named = (colony: typeof aria, name: string) => colony.people.filter(person => person.name === name);

test('each colony lists everyone in its latest snapshot, with the living counted', () => {
  assert.deepEqual([aria.people.length, aria.living], [53, 37]);
  assert.deepEqual([voss.people.length, voss.living], [55, 43]);
  assert.deepEqual(
    departmentsOf(aria.people).map(department => [department.name, department.people.length]),
    [['Administration', 1], ['Agriculture', 17], ['Engineering', 10], ['Medical', 7], ['Psychology', 2], ['Science', 16]],
  );
  assert.equal(new Set(aria.people.map(person => person.id)).size, 53, 'every person has an id of their own');
});

test('a person is told apart by id: two people of one colony who share a name are two', () => {
  const sols = named(aria, 'Sol Tanaka');
  assert.equal(sols.length, 2);
  assert.notEqual(sols[0].id, sols[1].id);
  assert.deepEqual(sols.map(person => [person.department, person.joinedTurn, person.born]).sort(), [['agriculture', 2, true], ['science', 5, true]]);
  assert.equal(findPeople(aria.people, 'sol tanaka').length, 2);
});

test('a row says when the person joined, was born and died', () => {
  const [erik] = named(aria, 'Erik Lindqvist');
  assert.equal(rowLine(erik), 'Senior Structural Engineer · Joined turn 1');
  assert.equal(rowName(erik), 'Erik Lindqvist, Senior Structural Engineer, Engineering, joined turn 1');
  const agricultureSol = named(aria, 'Sol Tanaka').find(person => person.department === 'agriculture')!;
  assert.equal(rowLine(agricultureSol), 'Junior Research Specialist · Born turn 2');
  const [carlos] = named(aria, 'Carlos Fernandez');
  assert.deepEqual([carlos.alive, carlos.diedTurn], [false, 5]);
  assert.equal(rowName(carlos), 'Carlos Fernandez, Senior Geologist, Engineering, joined turn 1, died turn 5');
  const [amaraUnderAria] = named(aria, 'Amara Osei');
  const [amaraUnderVoss] = named(voss, 'Amara Osei');
  assert.deepEqual([amaraUnderAria.diedTurn, amaraUnderVoss.alive], [6, true]);
  assert.deepEqual(
    [1, 2, 3, 5, 6].map(turn => aria.people.filter(person => person.joinedTurn === turn).length),
    [30, 9, 4, 4, 6],
  );
});

test("the colony's turns hold each event's title, the decision and how it ended", () => {
  assert.deepEqual(aria.turns.map(turn => [turn.turn, turn.time]), [[1, 2035], [2, 2043], [3, 2051], [4, 2059], [5, 2067], [6, 2075]]);
  const second = aria.turns[1];
  assert.equal(second.title, 'Perchlorate in the Water Loop: Quiet Poison, Slow Fallout');
  assert.equal(second.decision, 'Run the full cycle and re-calibrate on the fly.');
  assert.equal(second.outcome, 'risky_failure');
  assert.deepEqual([second.births, second.deaths], [9, 1]);
  assert.equal(turnTag(second), 'T2 · 2043');
  assert.equal(shortTitle(second.title), 'Perchlorate in the Water Loop');
  assert.equal(runLine(record.scenario, true, runSpan(aria)), 'Mars Genesis, the example run. 6 turns, 2035 to 2075.');
  assert.equal(runLine(record.scenario, false, runSpan(aria)), 'Mars Genesis. 6 turns, 2035 to 2075.');
  assert.equal(mapLine(aria, true), 'Turn 6: 37 alive. A tile is a department, a ring a person.');
  assert.equal(mapLine(aria, false), 'Turn 6: 37 alive. Rings show who you chose or found.');
});

test("a person's questions come from their own colony's turns, and name its leader", () => {
  const [erik] = named(aria, 'Erik Lindqvist');
  assert.deepEqual(questionsFor(aria, erik).map(question => [question.text, question.event]), [
    ['What happened to you at turn 2?', 'Perchlorate in the Water Loop'],
    ['Was Aria Chen right at turn 2?', 'Run the full cycle and re-calibrate on the fly.'],
    ['Looking back from 2075, what would you change?', 'Legacy Assessment'],
  ]);
  assert.equal(questionsFor(aria, erik)[0].sent, 'What happened to you at turn 2, “Perchlorate in the Water Loop”?');
  // The last question is sent with its turn and event named too, so the answer knows which is meant.
  assert.equal(questionsFor(aria, erik)[2].sent, 'Looking back from 2075, after turn 6, “Legacy Assessment”, what would you change?');
  const [erikUnderVoss] = named(voss, 'Erik Lindqvist');
  const underVoss = questionsFor(voss, erikUnderVoss);
  assert.equal(underVoss[1].text, 'Was Dietrich Voss right at turn 2?');
  assert.equal(underVoss[0].event, 'Perchlorate Spike Suspected in Stored Water');
  const [orion] = named(aria, 'Orion Yamamoto');
  assert.deepEqual(questionsFor(aria, orion).map(question => question.text), ['What was turn 6 like for you?']);
});

test('three living people stand ready to start with, two who were there from turn 1 and one born in the run', () => {
  const starters = startersOf(aria);
  assert.deepEqual(starters.map(starter => [starter.person.name, starterLine(starter.person), starter.question.text]), [
    ['Dr. Yuki Tanaka', 'Senior Physician, Radiation Medicine since turn 1', 'What happened to you at turn 2?'],
    ['Mei Okafor', 'Lead Nutrition Specialist since turn 1', 'Was Aria Chen right at turn 2?'],
    ['Zan Ito', 'Born at turn 2', 'Looking back from 2075, what would you change?'],
  ]);
  assert.ok(starters.every(starter => starter.person.alive));
  assert.equal(new Set(starters.map(starter => starter.person.department)).size >= 2, true);
  assert.equal(startersOf(voss).length, 3);
});

test('the line on what a person lived through is built from the turns they lived', () => {
  const [erik] = named(aria, 'Erik Lindqvist');
  assert.equal(livedLine(aria, erik), 'Joined at turn 1. Lived through all 6 turns, from Landfall in 2035 to Legacy Assessment in 2075.');
  assert.equal(headLine(erik, 'Aria Chen', 'colony'), "Senior Structural Engineer, Engineering · Aria Chen's colony · Simulated person");
  // A turn's deaths come before its event: he died at turn 5 and lived turns 1 to 4.
  const [carlos] = named(aria, 'Carlos Fernandez');
  assert.equal(livedLine(aria, carlos), 'Carlos Fernandez died at turn 5 and answers from turns 1 to 4.');
  const liam = named(aria, 'Liam Nkomo')[0];
  assert.equal(liam.diedTurn, 2);
  assert.equal(livedLine(aria, liam), 'Liam Nkomo died at turn 2 and answers from turn 1.');
  const [orion] = named(aria, 'Orion Yamamoto');
  assert.equal(livedLine(aria, orion), 'Born at turn 6. Lived through 1 turn, Legacy Assessment in 2075.');
  assert.equal(firstName('Dr. Yuki Tanaka'), 'Yuki');
  assert.equal(firstName('Erik Lindqvist'), 'Erik');
});

test('Find narrows by name, role and department', () => {
  assert.ok(findPeople(aria.people, 'engineer').some(person => person.name === 'Erik Lindqvist'));
  assert.equal(findPeople(aria.people, 'psychology').length, 2);
  assert.deepEqual(findPeople(aria.people, 'zzz'), []);
  assert.equal(findPeople(aria.people, '  ').length, 53);
});

test('a run that holds no snapshot lists the people who reacted, and says nothing of when they joined', () => {
  const colony = buildChatColony('Aria Chen', 'The Visionary', [
    { type: 'turn_start', data: { turn: 1, time: 2035, title: 'Dust storm over the landing site', births: 0, deaths: 0 } },
    { type: 'agent_reactions', data: { turn: 1, time: 2035, reactions: [{ agentId: 'mira-okafor', name: 'Mira Okafor', role: 'Engineer', department: 'engineering' }] } },
  ]);
  assert.equal(colony.people.length, 1);
  const [mira] = colony.people;
  assert.deepEqual([mira.id, mira.joinedKnown, mira.alive, mira.wordTurns], ['mira-okafor', false, true, [1]]);
  assert.equal(rowLine(mira), 'Engineer');
  assert.equal(rowName(mira), 'Mira Okafor, Engineer, Engineering');
  assert.equal(starterLine(mira), 'Engineer');
});

test('where the snapshots begin after the first turn, the earliest one says nothing of when its people joined or died', () => {
  const events: ChatSourceEvent[] = [
    ...[1, 2, 3].map(turn => ({ type: 'turn_start', data: { turn, time: 2034 + turn, title: `Event ${turn}` } })),
    { type: 'systems_snapshot', data: { turn: 3, time: 2037, agents: [
      { agentId: 'a', name: 'Ada', department: 'science', role: 'Chemist', alive: true, marsborn: false },
      { agentId: 'b', name: 'Ben', department: 'science', role: 'Physicist', alive: false, marsborn: false },
    ] } },
  ];
  const [ada, ben] = buildChatColony('Leader', '', events).people;
  assert.deepEqual([ada.joinedKnown, ada.joinedTurn, ada.born], [false, 1, false]);
  assert.deepEqual([ben.alive, ben.diedTurn], [false, undefined]);
});

test('events that begin after the run's first turn say who was there, never when they joined or died', () => {
  // A feed that kept its latest frames alone, or a fork that starts at its parent's turn: the first title and the
  // first snapshot are both of turn 3.
  const events: ChatSourceEvent[] = [
    ...[3, 4].map(turn => ({ type: 'turn_start', data: { turn, time: 2034 + turn, title: `Event ${turn}` } })),
    ...[3, 4].map(turn => ({ type: 'systems_snapshot', data: { turn, time: 2034 + turn, agents: [
      { agentId: 'a', name: 'Ada', department: 'science', role: 'Chemist', alive: true, marsborn: false },
      { agentId: 'b', name: 'Ben', department: 'science', role: 'Physicist', alive: false, marsborn: false },
      { agentId: 'c', name: 'Cy', department: 'science', role: 'Child', alive: turn === 3, marsborn: true },
      ...(turn === 4 ? [{ agentId: 'd', name: 'Di', department: 'science', role: 'Child', alive: true, marsborn: true }] : []),
      null,
    ] } })),
  ];
  const [ada, ben, cy, di] = buildChatColony('Leader', '', events).people;
  // Present at the oldest turn the events hold: nothing says when they joined, and a death seen there has no turn.
  assert.deepEqual([ada.joinedKnown, ada.born], [false, false]);
  assert.equal(rowLine(ada), 'Chemist');
  assert.deepEqual([ben.alive, ben.diedTurn], [false, undefined]);
  // What changes after that turn is that turn's own.
  assert.deepEqual([cy.alive, cy.diedTurn], [false, 4]);
  assert.deepEqual([di.joinedKnown, di.joinedTurn, di.born], [true, 4, true]);
  // An entry of the roster that is no object names nobody.
  assert.equal(buildChatColony('Leader', '', events).people.length, 4);
});
