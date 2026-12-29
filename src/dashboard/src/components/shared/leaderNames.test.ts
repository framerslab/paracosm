/** The judge's letters read as the leaders' names, on what judges have written. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { namedVerdict, withLeaderNames } from './leaderNames';

const NAMES = ['Aria Chen', 'Dietrich Voss'] as const;
const named = (text: string) => withLeaderNames(text, NAMES);

test('the letters of a saved verdict read as the leaders', () => {
  assert.equal(
    named('B’s most consequential edge was the food-and-infrastructure buildout: 113 months of food and 15 modules versus A’s 42.7 months and 6.69 modules, paired with fewer deaths.'),
    'Dietrich Voss’s most consequential edge was the food-and-infrastructure buildout: 113 months of food and 15 modules versus Aria Chen’s 42.7 months and 6.69 modules, paired with fewer deaths.',
  );
  assert.equal(named('- Morale: A leads 99.1% vs 98.5%, a tiny edge of 0.6 points. A’s charismatic style kept spirits higher.'),
    '- Morale: Aria Chen leads 99.1% vs 98.5%, a tiny edge of 0.6 points. Aria Chen’s charismatic style kept spirits higher.');
  assert.equal(named('Power: A leads 707 vs 465. A clearly prioritized energy; A converted effort into power, but B wins population.'),
    'Power: Aria Chen leads 707 vs 465. Aria Chen clearly prioritized energy; Aria Chen converted effort into power, but Dietrich Voss wins population.');
  assert.equal(named('Leader A forged 9 tools and Colony B 10. Therefore B wins.'), 'Aria Chen forged 9 tools and Dietrich Voss 10. Therefore Dietrich Voss wins.');
  assert.equal(named('A and B both kept morale high.'), 'Aria Chen and Dietrich Voss both kept morale high.');
  // A verb nobody listed is read by its shape and by what follows it.
  assert.equal(named('A survived with fewer deaths; B lost more people. A maintains its lead. A scores 43 against 37.'),
    'Aria Chen survived with fewer deaths; Dietrich Voss lost more people. Aria Chen maintains its lead. Aria Chen scores 43 against 37.');
  // Many things follow a verb, since no article stands before them.
  assert.equal(named('A protected colonists; B lost more people. A reduced rations by half.'), 'Aria Chen protected colonists; Dietrich Voss lost more people. Aria Chen reduced rations by half.');
  assert.equal(named('A secured the water loop. A collapsed, B did not. A recovered.'), 'Aria Chen secured the water loop. Aria Chen collapsed, Dietrich Voss did not. Aria Chen recovered.');
  assert.equal(named('A protected people from harm; B lost more.'), 'Aria Chen protected people from harm; Dietrich Voss lost more.');
  // The other leader, a vowel, a figure and the clause's end never follow an article.
  assert.equal(named('A beats B on food. A outspent B by far. B held 43 — A 37.'), 'Aria Chen beats Dietrich Voss on food. Aria Chen outspent Dietrich Voss by far. Dietrich Voss held 43 — Aria Chen 37.');
  assert.equal(named('Population: A 37, B 43. Morale: A (99.1%) vs B (98.5%).\nWinner: B. Second: A.'),
    'Population: Aria Chen 37, Dietrich Voss 43. Morale: Aria Chen (99.1%) vs Dietrich Voss (98.5%).\nWinner: Dietrich Voss. Second: Aria Chen.');
  assert.equal(named('B Beats A In Food, B Leads A By Far'), 'Dietrich Voss Beats Aria Chen In Food, Dietrich Voss Leads Aria Chen By Far');
});

test('a letter in a person’s name is theirs', () => {
  const own = (text: string) => withLeaderNames(text, ['Lyndon B. Johnson', 'A. Macdonald']);
  assert.equal(own('Lyndon B. Johnson held a clear edge, and B fell back.'), 'Lyndon B. Johnson held a clear edge, and A. Macdonald fell back.');
  assert.equal(own('Winner: A. Macdonald, by more than A had.'), 'Winner: A. Macdonald, by more than Lyndon B. Johnson had.');
});

test('the article, and a letter that names something else, stay as they are', () => {
  for (const text of [
    'A bold, exploratory approach delivered higher power.',
    'The run was close. A single tank failed in turn 2.',
    'Notes:\n- A red-team paper went public.',
    'A failed tank cost four lives. A need for water grew. A measured, careful plan held.',
    'A proposed rations cut stalled. A managed crisis in turn 3. A people without water.',
    'A systems failure followed. A series of leaks. A crisis in the loop. A Mars colony in trouble.',
    'A limited approach, a hundred times over. A shared on-site lab. A loss of power.',
    'They fell back to Plan B after Tank A leaked.',
    'An A/B test of vitamin B12 and vitamin B.',
    'Modules A and B failed, and so did Tanks A or B.',
    'She said “A quiet poison” again.',
    'After A Slow Start, Food Grew. Voss gambled — A bold move. Result: A 12-point lead. A one-off gain. A European loan.',
    'The U.S.A. sent word, and so did Mary B. Shelley and John A. Macdonald.',
  ]) assert.equal(named(text), text);
});

test('a pair’s verdict is read with the names in every field the judge wrote, and the recorded one stays as it was', () => {
  const recorded = {
    winner: 'B', winnerName: 'Dietrich Voss', leaderA: { name: 'Aria Chen' }, leaderB: { name: 'Dietrich Voss' },
    headline: 'B wins on food', summary: 'A spent more.', keyDivergence: 'B’s edge was food.', reasoning: '- Morale: A leads.', scores: { a: {}, b: {} },
  };
  const before = JSON.stringify(recorded);
  assert.deepEqual(namedVerdict(recorded), {
    ...recorded, headline: 'Dietrich Voss wins on food', summary: 'Aria Chen spent more.', keyDivergence: 'Dietrich Voss’s edge was food.', reasoning: '- Morale: Aria Chen leads.',
  });
  assert.equal(JSON.stringify(recorded), before);
  // No pair, or no names: nothing to put in the letters' place.
  for (const other of [null, { mode: 'cohort', winner: 'Aria Chen', summary: 'A and B' }, { winner: 'A', summary: 'A leads.' }]) assert.equal(namedVerdict(other), other);
});
