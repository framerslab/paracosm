/**
 * The eight built-in scenarios as Studio's Start from list shows them.
 *
 * Each row's words stand in the page, so the list opens whole: nothing in it
 * waits for the server, and no row changes once it is drawn. They are the
 * scenario files' own (`scenarios/`), which startScenarios.test.ts holds them
 * to, so a file that changes its summary or its figures fails the test until
 * its row says the same. A press opens the file itself, read from the server.
 *
 * @module paracosm/dashboard/studio/creator/builtinStarts
 */

/** A built-in scenario by the id its file carries, with the words of its row. */
export interface BuiltinStart {
  id: string;
  name: string;
  /** The file's one-line summary (`labels.summary`). */
  summary: string;
  /** People at the start, departments and turns, as the file sets them. */
  people: number;
  departments: number;
  turns: number;
}

/** The built-in scenarios, one for each scenario file in `scenarios/`, in the list's order. */
export const BUILTIN_STARTS: readonly BuiltinStart[] = [
  {
    id: 'mars-genesis', name: 'Mars Genesis',
    summary: 'Two leaders decide how a Mars colony uses its people and supplies.',
    people: 100, departments: 5, turns: 6,
  },
  {
    id: 'lunar-outpost', name: 'Lunar Outpost',
    summary: 'A crew at the Moon\'s south pole. Two commanders decide how hard to push.',
    people: 50, departments: 5, turns: 8,
  },
  {
    id: 'deep-ocean-station', name: 'Deep Ocean Station',
    summary: 'A research station on the sea floor. Two captains weigh discovery against safety.',
    people: 50, departments: 5, turns: 8,
  },
  {
    id: 'atlas-lab', name: 'Atlas Lab',
    summary: 'Two lab directors decide whether a new model is ready to release.',
    people: 480, departments: 5, turns: 6,
  },
  {
    id: 'corporate-quarterly', name: 'Q-Scope Corp',
    summary: 'Two executives decide when to hire, cut costs and ship products.',
    people: 40, departments: 5, turns: 12,
  },
  {
    id: 'dual-superintelligence-council', name: 'Dual Superintelligence Council',
    summary: 'A council weighs whether to expand the work of two AI systems or keep them under tighter control.',
    people: 30, departments: 5, turns: 6,
  },
  {
    id: 't2d-glp1-protocol', name: 'T2D + GLP-1 Care',
    summary: 'Two fictional doctors follow one patient over two years.',
    people: 1, departments: 5, turns: 6,
  },
  {
    id: 'product-first-week', name: 'First Week With a Tool',
    summary: 'Two fictional product leads follow one new user through a first week with a tool.',
    people: 1, departments: 5, turns: 4,
  },
];

/** A row's figures as Run writes them: "100 people · 5 departments · 6 turns". */
export function figuresLine({ people, departments, turns }: { people: number; departments: number; turns: number }): string {
  const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
  return [count(people, 'person', 'people'), count(departments, 'department', 'departments'), count(turns, 'turn', 'turns')].join(' · ');
}
