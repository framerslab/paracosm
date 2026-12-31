/** The heading of the saved runs in Library. */
export const SAVED_RUNS = 'Saved runs';
/** What Saved runs says while the browser keeps none. */
export const NO_SAVED_RUNS = 'No saved runs yet.';
/** The heading over the runs this browser keeps. */
export const LOCAL_RUNS = 'Kept in this browser';
/** The key that puts a kept run back on screen. */
export const RESTORE_RUN = 'Restore';
/** The key that clears the runs this browser keeps. */
export const CLEAR_LIST = 'Clear this list';
/** The question Clear this list asks before it clears anything. */
export const CLEAR_LIST_QUESTION = 'Clear the runs kept in this browser?\n\n' +
  "This also clears the run on screen and its cached events. It lets go of this browser's run on the server, and stops it if it is running.\n\n" +
  'Server run records, saved replays and output files are kept.';
/** The question Restore asks while another run is on screen. */
export const REPLACE_RUN = 'Replace the run on screen with this one?';
/** Why Restore waits: a live run's events would join the kept run's. */
export const RESTORE_WAITS = 'Restore opens once the run on screen ends.';
/** Studio's dashboard file picker. */
export const OPEN_RUN_FILE = 'Open a run file';
/** The line under Open a run file: which file it opens. */
export const OPEN_RUN_FILE_HINT = 'A run you saved with Save in the run actions menu, as a .json file.';

/** The tabs share their names with the site header. */
export { TAB_NAMES } from '../../../../../assets/site-header.js';

/** Watch your last run again, and a failed tab's Try again key with its busy label. */
export { WATCH_LAST_RUN, TRY_AGAIN, trying as TRYING } from '../quickstart/first-screen/words';
/** The link from an empty Watch or Reports to the Run tab. */
export const GO_TO_RUN = 'Go to Run';
/** Watch's title with no run. */
export const EMPTY_WATCH_TITLE = 'No run yet.';
/** Watch's line with no run: how a run gets there. */
export const EMPTY_WATCH_BODY = 'Set up a run on the Run tab, then press Start. The run shows here, turn by turn.';
/** Reports' title with no run. */
export const EMPTY_REPORTS_TITLE = 'No report yet.';
/** Reports' line with no run: when a report is written. */
export const EMPTY_REPORTS_BODY = 'A report is written when a run ends: a verdict for a pair, a ranking by quarters for 3 or more leaders.';
/** Reports' title over a digital twin's run, which has one leader and no verdict. */
export const TWIN_REPORTS_TITLE = 'A digital twin has no report.';
/** Reports' line over a digital twin's run: where to read it. */
export const TWIN_REPORTS_BODY = 'Watch shows its run and its result. A report is written for a Simulation’s run.';
/** The link from Reports to a digital twin's run. */
export const OPEN_WATCH = 'Open Watch';
/** What a tab says when its module did not load. */
export const TAB_FAILED = 'This tab did not load.';
/** What a tab says when it cannot load because the page is offline. */
export const TAB_OFFLINE = 'You are offline. This tab loads when you are back online.';
/** What a loading tab says to a screen reader. */
export const TAB_LOADING = 'Loading tab…';
/** What Watch and Reports say when their run's feed failed and stays failed. */
export const TAB_RUN_FAILED = 'The run did not load.';
/** What the run's status line says of a saved run that did not load, or is slow to, on a tab that shows something else. */
export const SAVED_RUN_NOT_IN = 'The saved run did not load.';
export const SAVED_RUN_SLOW = 'The saved run is taking longer than usual.';
/** What a tab says when its content is taking longer than usual. */
export const TAB_STALLED = 'This is taking longer than usual.';
/** What Watch and Reports say while the page's scenario request is retried. */
export const TAB_SCENARIO_RETRYING = 'Checking the scenario. Retrying.';
