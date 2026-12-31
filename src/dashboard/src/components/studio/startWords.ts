/**
 * The words of Studio's start screen that wait on nothing, in one place, so
 * the screen and its placeholder (StudioPlaceholder.tsx) say the same.
 *
 * @module paracosm/dashboard/studio/startWords
 */

/** Studio's two tabs, in order. */
export const STUDIO_SUB_TABS = [
  { id: 'author' as const, label: 'Author' },
  { id: 'branches' as const, label: 'Branches' },
];

/** The start's heading and the line under it. */
export const START_HEADING = 'Make a scenario';
export const START_LEAD = 'A scenario is the file a run plays. Start from one below, or drop a file.';
/** The key that opens the file picker. */
export const CHOOSE_A_FILE = 'Choose a file';

/** The Start from list: its heading, the rows before the built-ins, and the built-ins' heading with its line. */
export const START_FROM = 'Start from';
export const OWN_STARTS = [
  { key: 'blank', name: 'Blank', lines: ['The parts every scenario needs, empty.'] },
  { key: 'template', name: 'Template', lines: ['A small scenario that runs as it is: 2 departments, 2 measures, 6 turns.'] },
];
export const BUILTINS_HEAD = { name: 'Built-in scenarios', line: 'Each opens as your copy.' };

/** The heading over the visitor's own scenarios, and what stands there with none. */
export const YOUR_SCENARIOS = 'Your scenarios';
export const NOTHING_SAVED = 'Nothing saved in this browser. A scenario you save shows here.';

/** The kinds of file the tab opens, and where each opens, with the line on what happens to a file. */
export const FILE_KINDS = [
  { name: 'Scenario', rest: 'opens here to edit' },
  { name: 'Saved run', rest: 'opens on Watch' },
  { name: 'Bundle of runs', rest: 'up to 50 runs, 10 MB · opens in Studio' },
];
export const FILES_NOTE = 'A file is read in this page. Saving a scenario sends it to this server.';
/** The scenario file reference (docs/SCENARIO_FILE.md): its link's words and its address. */
export const SCENARIO_FILE_REFERENCE = 'Scenario file reference';
export const SCENARIO_REFERENCE = 'https://github.com/framerslab/paracosm/blob/master/docs/SCENARIO_FILE.md';
