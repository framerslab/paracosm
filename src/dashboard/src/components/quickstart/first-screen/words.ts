/**
 * Every word the Run tab's first screen shows, as constants and as
 * functions that fill in the run's figures. A number never breaks from its
 * unit: a no-break space (U+00A0) stands between them. Quotes and
 * apostrophes are curly, and an ellipsis is the one character.
 *
 * @module paracosm/dashboard/quickstart/first-screen/words
 */

import { singularize } from '../../../hooks/useScenarioLabels.helpers.js';
import { outcomeWords } from '../../shared/outcomeWords';

/** A no-break space: a number and its unit stay on one line. */
export const NBSP = '\u00a0';

/** The page's title, as the browser's tab shows it. */
export const PAGE_TITLE = 'Simulate one scenario side by side under different leaders | Paracosm';

/** The page's description for search and sharing. */
export const PAGE_DESCRIPTION = 'Run one scenario 2 to 300 times from the same start and see, turn by turn, where each leader’s run parts. An AI event director writes the crises.';

/** The place a scenario that names none is said to be. */
export const FALLBACK_PLACE = 'this scenario';

/** A count and its unit, kept together: "6 turns", "1 turn". */
export function countOf(n: number, one: string, many: string): string {
  return `${n}${NBSP}${n === 1 ? one : many}`;
}

/** One of the demo's figures beside the scenario's own: the figure the run uses and the scenario's. */
export interface CappedFigure {
  run: number;
  own: number;
}

/**
 * The line beside the figures when the hosted demo runs fewer people,
 * departments or turns than the scenario names: "The demo runs 30 of 100
 * colonists and 3 of 5 departments for 6 turns." Null when the demo runs
 * the scenario whole. The people are named by the scenario's own noun, in
 * the singular for one person (`one`, else the singular of the noun, and
 * "person" for "people"): "The demo runs 1 patient for 2 of 6 turns."
 */
export function demoCapLine(o: { noun: string; one?: string; people: CappedFigure; departments?: CappedFigure; turns: CappedFigure }): string | null {
  const people = o.people.run < o.people.own;
  const departments = o.departments !== undefined && o.departments.run < o.departments.own;
  const turns = o.turns.run < o.turns.own;
  if (!people && !departments && !turns) return null;
  const of = (f: CappedFigure, unit: string) => (f.run < f.own ? `${f.run}${NBSP}of ${f.own}${NBSP}${unit}` : `${f.own}${NBSP}${unit}`);
  const one = o.one ?? (o.noun.toLowerCase() === 'people' ? 'person' : singularize(o.noun));
  const who = of(o.people, o.people.own === 1 ? one : o.noun);
  const among = departments && o.departments ? ` and ${of(o.departments, 'departments')}` : '';
  const turnUnit = o.turns.run === 1 && o.turns.own === 1 ? 'turn' : 'turns';
  return `The demo runs ${who}${among} for ${of(o.turns, turnUnit)}.`;
}

/**
 * The Run tab's line for a scenario link opened in a browser that keeps no
 * cookie: which scenario the link opens, and which one Run shows instead.
 */
export function linkedScenarioLine(linked: string, shown: string): string {
  return `This link opens ${linked} in a browser that keeps cookies. This browser keeps none, so Run shows ${shown}.`;
}

/** The line under the figures when the hosted demo runs the scenario as it is written. */
export const DEMO_RUNS_WHOLE = 'The demo runs this scenario in full.';

/** The line under a free run's figures the visitor set, where the demo cuts none of them. */
export const FREE_RUNS_FIGURES = 'A free run takes these figures.';

/** The line under the figures on the visitor's own key: the figures above are the run's. */
export const OWN_KEY_RUNS = 'Runs on your own key, at these figures.';

/** The line under the figures on a self-hosted server's keys: the figures above are the run's. */
export const SERVER_KEYS_RUNS = 'Runs on this server’s keys, at these figures.';

/** The button at the figures' end: it opens their fields, and closes them. */
export const CHANGE_FIGURES = 'Change';
export const DONE = 'Done';
/** The button's spoken names. Each begins with the word it shows. */
export const CHANGE_FIGURES_SPOKEN = 'Change the run’s figures';
export const DONE_SPOKEN = 'Done with the run’s figures';

/** Beside a figure a free run holds. */
export const freeRunLimit = (max: number): string => `Up to ${max} on a free${NBSP}run`;

/** Said while a field holds what it cannot take: "Turns: choose 1 to 100." */
export const figureRange = (label: string, { min, max }: { min: number; max: number }): string =>
  `${label}: choose ${min} to ${max.toLocaleString('en-US')}.`;

/** Names the figures that are the visitor's, by their fields' labels. */
export const changedFigures = (labels: readonly string[]): string =>
  `Changed from the scenario’s own: ${labels.map(label => label.toLowerCase()).join(', ')}.`;

/** Gives the scenario's own figures back. */
export const PUT_BACK = 'Put back';

/**
 * The sentences under the scenario's name describe the shared start, the
 * event director and what differs between runs. A pair ends in a verdict.
 * A cohort ends in a report that ranks its leaders. The sentence about
 * Start appears when Start is available. The last two words stay together.
 */
export function scenarioSentences(o: { n: number; turns: number; place?: string; atLimit: boolean }): string {
  const place = o.place?.trim() || FALLBACK_PLACE;
  const runs = o.n <= 2 ? 'Two runs' : `${o.n}${NBSP}runs`;
  const comparison = `${runs} of ${place} start from the same state and play for ${countOf(o.turns, 'turn', 'turns')}, and an AI event director writes each run’s unscripted crises from what happens in it. Only the leader differs: its personality and its orders.`;
  const press = 'Press Start to watch them decide.';
  const end = o.n <= 2
    ? `At the end, a verdict says who won and${NBSP}why.`
    : `At the end, a report ranks them on morale, population and${NBSP}deaths.`;
  return o.atLimit ? `${comparison} ${end}` : `${comparison} ${press} ${end}`;
}

/** Said beside the broken-link mark while the page asks for the scenario again. */
export const scenarioError = 'The scenario did not load. Trying again.';

/** Said beside the broken-link mark while the page is offline. */
export const scenarioOffline = 'You are offline. The scenario loads when you are back online.';

/** The key that asks for the scenario at once. */
export const tryNow = 'Try now';

/** The same key while it asks. */
export const trying = 'Trying…';

/** The placeholder name the loading shape is drawn over; never shown. */
export const LOADING_NAME = 'Scenario name';

/** The premise a loading shape is drawn over, about as long as a built-in scenario's own; the shape alone shows, never the words. */
export const LOADING_PREMISE = 'First permanent colony, one hundred people in hostile terrain. The visionary bets on bold experimentation, the engineer on proven systems. Their traits shape every crisis call they make.';

/* The Digital twin tab. */

/** The tab's heading and lead. */
export const TWIN_HEADING = 'Digital twin';
export const TWIN_LEAD = 'Test one change on one person or organisation and read how they respond, turn by turn.';

/* The leaders (a pair). */

/** A leader's place figure as a screen reader says it: "Leader 1". */
export const placeSpoken = (place: number): string => `Leader ${place}`;

/** The name a leader's card takes while the scenario writes no leaders: "Leader 1". */
export const unnamedLeader = (place: number): string => `Leader ${place}`;

/**
 * A switch key's spoken name. It holds the words the key shows, the place
 * figure and the name, so a person who says what they see is understood:
 * "Show leader 1 Aria Chen". A leader named by its place alone, whose key
 * shows no separate figure: "Show Leader 1".
 */
export const showLeader = (name: string, place?: number): string =>
  (place === undefined ? `Show ${name}` : `Show leader ${place} ${name}`);

/** The spoken name of the two leaders' part of the screen. */
export const LEADERS_SPOKEN = 'Leaders';

/** The short capital mark over a leader's six scores. */
export const SCORES_MARK = 'SCORES';

/** The short capital mark over a leader's written orders. */
export const ORDERS_MARK = 'ORDERS';

/** The six scores' names, in the order every block of scores draws them. */
export const TRAIT_NAMES = {
  openness: 'Openness',
  conscientiousness: 'Conscientiousness',
  extraversion: 'Extraversion',
  agreeableness: 'Agreeableness',
  emotionality: 'Emotionality',
  honestyHumility: 'Honesty-humility',
} as const;

/** The quiet line over each block of six scores: what the two ticks on a bar mark. */
export const MIDDLE_BAND = `Middle band 0.35${NBSP}to${NBSP}0.65`;

/** The note under a leader's orders. */
export const HEXACO_NOTE = 'HEXACO is a six-trait personality model. The six scores above are this leader’s.';

/** Said on each card of a scenario that writes no leaders. */
export const NO_WRITTEN_LEADERS = 'This scenario has no written leaders. Paracosm writes them when you press Start.';

/** The placeholder words the loading shapes of a leader's card are drawn over; never shown. */
export const LOADING_LEADER = {
  name: 'Leader name',
  title: 'The leader’s title',
  orders: 'You are the leader of this run. You lead in your own way and weigh every choice against what you value. You hold to your methods when the turn goes badly, you say what you see, and you carry the people with you. Your six scores shape every decision you make here.',
} as const;

/* The shared colony panel (before Start). */

/** The panel's header mark, in the grid's own type. */
export const TURN_ZERO_MARK = 'TURN 0';

/**
 * The panel's figures: "5 key people". The panel states no count of
 * departments: the scenario line's figures state the departments the run
 * uses, and that is the one count of them on the screen.
 */
export function colonyFigures(o: { keyPeople: number }): string {
  return countOf(o.keyPeople, 'key person', 'key people').replace(' ', NBSP);
}

/**
 * The panel's caption: every colony starts from the same people, the key
 * people among them. A pair says "Both colonies"; 3 to 300 leaders say how
 * many colonies.
 */
export function colonyCaption(o: { leaders: number; population: number; keyPeople: number }): string {
  const colonies = o.leaders <= 2 ? 'Both colonies' : `All ${o.leaders}${NBSP}colonies`;
  const among = o.keyPeople === 1 ? `this${NBSP}1` : `these${NBSP}${o.keyPeople}`;
  return `${colonies} start with the same ${countOf(o.population, 'person', 'people')}, ${among} among them. Each leader’s decisions make them${NBSP}diverge.`;
}

/** The panel's spoken name, the text alternative of its drawing. */
export function colonySpoken(o: { population: number; keyPeople: number }): string {
  const people = `${o.population} ${o.population === 1 ? 'person' : 'people'}`;
  return `The colony at turn 0: ${o.keyPeople} of its ${people}, the same for every leader`;
}

/** Said in the panel's frame when the scenario names no key people. */
export const NO_KEY_PEOPLE = 'This scenario names no key people. Its colony is drawn when the run starts.';

/** The key line under the field: each word beside its glyph. */
export const COLONY_KEY = { department: 'Department', person: 'Person', featured: 'Featured person' } as const;

/* The run's size. */

/** The key on a leader's card that opens its form, by the leader's name to a screen reader. */
export const EDIT = 'Edit';
export const editLeader = (name: string): string => `Edit ${name}`;
export const doneWithLeader = (name: string): string => `Done with ${name}`;
export const putBackLeader = (name: string): string => `Put back ${name}`;
export const REMOVE = 'Remove';
export const removeLeader = (name: string): string => `Remove ${name}`;
export const editingLeader = (name: string): string => `${name}, editing`;

/** On the card of a leader the visitor changed. */
export const CHANGED_LEADER = 'Changed for your runs';

/** On the card of a leader with no orders of its own. */
export const NO_ORDERS_YET = 'No orders yet. Paracosm writes them from the title and the scores.';

/** A leader's form. */
export const LEADER_FORM = {
  name: 'Name',
  title: 'Title',
  orders: 'Orders',
  startFrom: 'Start from',
  chooseProfile: 'Choose a profile',
  noName: 'A leader needs a name.',
  nameTaken: 'That name belongs to another leader of this run.',
  noOrders: 'Left empty, Paracosm writes them from the title and the scores.',
  scoreRange: (trait: string) => `${trait}: choose 0 to 1.`,
} as const;

/** The most characters of a leader's orders a free run reads (MAX_ORDER_CHARS in src/engine/presets/fill-instructions.ts). */
export const FREE_ORDER_CHARS = 400;

/** Under the orders of a leader a free run plays. */
export const orderCount = (length: number): string => (length > FREE_ORDER_CHARS
  ? `${length} characters. A free run reads the first ${FREE_ORDER_CHARS}.`
  : `${length} of ${FREE_ORDER_CHARS} characters on a free${NBSP}run`);

/** The two keys that say who writes a run's leaders. */
export const WRITE_LEADERS = 'Write them yourself';
export const LET_PARACOSM_WRITE = 'Let Paracosm write them';

/** Said over the cards of a run whose leaders the visitor writes. */
export const ownLeaders = (n: number): string => `This run takes these ${n}${NBSP}leaders.`;

/** The short capital mark over the leaders, beside the run's size. */
export const LEADERS_MARK = 'LEADERS';

/** The run's size in words: "2 leaders". */
export const leadersCount = (n: number): string => countOf(n, 'leader', 'leaders');

/** Said under the size of a run on the host's keys. */
export const freeSizeLine = (o: { free: number; max: number }): string =>
  `A free run has ${leadersCount(o.free)}. With your own API key, a run can have up to${NBSP}${o.max}.`;

/** The spoken name of the field that holds the size. */
export const NUMBER_OF_LEADERS = 'Number of leaders';

/** The spoken names of the two keys beside the field. */
export const FEWER_LEADERS = 'Fewer leaders';
export const MORE_LEADERS = 'More leaders';

/** Said while a typed size is out of range or not a whole number. */
export const chooseSize = (o: { min: number; max: number }): string => `Choose ${o.min} to ${o.max}${NBSP}leaders.`;

/** Said beside the fewer key at the fewest leaders a run takes. */
export const fewestLine = (min: number): string => `${min} is the fewest a run takes.`;

/** Said beside the more key at the most leaders a run takes. */
export const mostLine = (max: number): string => `${max} is the most a run takes.`;

/** Said under the size when the server's settings did not load. */
export const SETTINGS_NOT_READ = 'The server’s settings could not be read. The server checks the size when you press Start.';

/** Said over the two written leaders of a run of 3 or more. */
export const writesAllLeaders = (n: number): string =>
  `Paracosm writes all ${n}${NBSP}leaders from this scenario when the run starts, in place of these${NBSP}two.`;

/* Start, its run line and its notice. */

/** Who pays for a run: the host's keys, the visitor's own key, or the server it runs on. */
type WhoPays = 'host' | 'own' | 'server';

/** The optional question over Start before a pair. */
export const WHO_WINS = 'Who do you think will win?';

/** What pressing the leader already picked does, said on its key. */
export const CLEAR_PICK = 'Press again to clear your pick';

/** The first line of the Start key; set in capitals by its style. */
export const START = 'Start';

/** Half minutes as a figure: 3.5 reads "3½", 4 reads "4", 0.5 reads "½". */
export function minutesFigure(minutes: number): string {
  const whole = Math.floor(minutes);
  const half = minutes - whole >= 0.5;
  if (whole === 0) return half ? '½' : '0';
  return half ? `${whole}½` : String(whole);
}

/** Half minutes as a screen reader says them, with their unit: "3 and a half minutes", "4 minutes", "half a minute". */
export function minutesSpoken(minutes: number): string {
  const whole = Math.floor(minutes);
  const half = minutes - whole >= 0.5;
  if (whole === 0) return half ? 'half a minute' : '0 minutes';
  if (half) return `${whole} and a half minutes`;
  return whole === 1 ? '1 minute' : `${whole} minutes`;
}

/** Whose keys a run is on, as Start's second line ends. */
const onWhoseKeys = (who: 'own' | 'server'): string => (who === 'own' ? 'on your own API key' : 'on this server’s API keys');

/**
 * Start's second line: the run's length, and from 3 leaders its size. A run
 * on the host's keys says about how long it takes; a run on the visitor's
 * key or a self-hosted server, which has not been timed, says whose keys.
 */
export function startSecondLine(o: { who: WhoPays; size: number; turns: number; minutes: number }): string {
  const turns = countOf(o.turns, 'turn', 'turns');
  if (o.who === 'host') {
    const unit = o.minutes <= 1 ? 'minute' : 'minutes';
    return `${turns}, about ${minutesFigure(o.minutes)}${NBSP}${unit}`;
  }
  const leaders = o.size > 2 ? `${leadersCount(o.size)}, ` : '';
  return `${leaders}${turns}, ${onWhoseKeys(o.who)}`;
}

/** Start's spoken name: "Start Mars Genesis: 6 turns, about 3 and a half minutes". Plain spaces, as a name is matched. */
export function startSpoken(o: { scenario: string; who: WhoPays; size: number; turns: number; minutes: number }): string {
  const turns = `${o.turns} ${o.turns === 1 ? 'turn' : 'turns'}`;
  if (o.who === 'host') return `${START} ${o.scenario}: ${turns}, about ${minutesSpoken(o.minutes)}`;
  const leaders = o.size > 2 ? `${o.size} leaders, ` : '';
  return `${START} ${o.scenario}: ${leaders}${turns}, ${onWhoseKeys(o.who)}`;
}

/** The key while the day's count is read, and while nothing is known yet. */
export const CHECKING_FREE_RUNS = 'Checking your free runs…';

/** The key from the press until the page opens the run. */
export const STARTING = 'Starting…';

/** The key while Paracosm writes the run's leaders. */
export const writingLeaders = (k: number): string => `Writing ${leadersCount(k)}…`;

/** The key while the page is offline, and the words beside it. */
export const YOU_ARE_OFFLINE = 'You are offline';
export const START_WHEN_ONLINE = 'Start works when you are back online.';

/** Said above Start when a run did not start and the page knows no nearer cause. */
export const RUN_DID_NOT_START = 'The run did not start. Press Start again.';

/** The run line's last word: a pair ends in a verdict, 3 to 300 leaders in a report, a digital twin in its result. */
export const RUN_END = { verdict: 'Verdict', report: 'Report', result: 'Result' } as const;

/**
 * The notice before a run on the host's keys: how many of the day's free
 * runs are left, with the time they reset when the server gave one. The held
 * Start bar says it with the line for what comes after, beside Start. The
 * figures and the clock time each stay on one line.
 */
export function noticeCount(o: { remaining: number; limit: number; resetTime?: string }): string {
  const reset = o.resetTime ? ` They reset at ${o.resetTime.replace(/ /g, NBSP)}.` : '';
  return `You have ${o.remaining}${NBSP}of${NBSP}${o.limit} free runs left today.${reset}`;
}

/** The count when it could not be read. */
export const NOTICE_COUNT_UNAVAILABLE = 'Free runs left today could not be read.';

/** The count while the hosted server is still answering. */
export const NOTICE_COUNT_LOADING = "Checking today's free-run count.";

/** The notice on a host with no cap on free runs. */
export const NOTICE_COUNT_UNLIMITED = 'You have unlimited free runs.';

/** What comes after the day's free runs; the replay clause shows only while the saved-run list holds a run. */
export const noticeAfter = (hasSavedRun: boolean): string => (hasSavedRun
  ? 'After that, replay a saved run for free, or add your own API key in Settings.'
  : 'After that, add your own API key in Settings.');

/** The first sentence of the notice before a run on the visitor's own key; the provider is named when the saved key tells which. */
export const ownKeyPays = (provider?: string): string =>
  `This run uses your ${provider ? `${provider} ` : ''}API key, and your provider bills you.`;

/** The notice before a run on the visitor's own key. */
export const noticeOwnKey = (provider?: string): string =>
  `${ownKeyPays(provider)} Runs on your key skip the daily limit and do not use your free runs. They are not held to this demo’s size, so they can be larger than the free run.`;

/** The notice on a server that is not the hosted demo. */
export const NOTICE_SERVER = 'This run uses this server’s API keys.';

/**
 * The estimate of what a run of 3 or more leaders costs, and what it rests
 * on. On the visitor's key it names the provider and models they saved,
 * where they saved both.
 */
export function estimateLine(o: { who: 'own' | 'server'; usd: string; provider?: string; models?: string }): string {
  if (o.who === 'server') {
    return `Estimated cost: about ${o.usd}${NBSP}USD on this server’s keys, from the mean cost of four pair runs measured on the hosted demo’s economy models. The server’s models set the real price.`;
  }
  const uses = o.provider && o.models ? ` Your run uses ${o.provider} (${o.models}) from your Settings, which set the real price.` : '';
  return `Estimated cost: about ${o.usd}${NBSP}USD on your key, from the mean cost of four pair runs measured on this demo’s economy models.${uses}`;
}

/**
 * Said in Start's place while no free run is left today: this internet
 * address's own are spent, or (`demo`) the demo's across every address are.
 */
export const atLimitReset = (resetTime?: string, scope?: 'address' | 'demo'): string => {
  const time = resetTime?.replace(/ /g, NBSP);
  if (scope === 'demo') return `${DEMO_RUNS_USED_UP}.${time ? ` They return at ${time}.` : ''}`;
  return `Your internet address has no free runs left today.${time ? ` They reset at ${time}.` : ''}`;
};

/** The demo's ceiling on the day's free runs, across every address, is reached. */
export const DEMO_RUNS_USED_UP = 'The demo’s free runs for today are used up';

/** Said with it where no line after it says how to start a run now. */
export const OWN_KEY_STARTS = 'You can start a run on your own API key.';

/** Why a run key's press started no run, on Watch, where the API key field is linked beside it. */
export const noRunLeftWords = (resetTime?: string, scope?: 'address' | 'demo'): string =>
  `${atLimitReset(resetTime, scope)}${scope === 'demo' ? ` ${OWN_KEY_STARTS}` : ''}`;

/** The second paragraph at the limit; its first sentence shows only while the saved-run list holds a run. */
export const atLimitAfter = (hasSavedRun: boolean): string =>
  `${hasSavedRun ? 'You can replay a saved run for free. ' : ''}To start a new run now, add your own API key in Settings: your provider bills you, and the run is not held to this demo’s size.`;

/** The filled key in Start's place, and the link beside Start, that replays the visitor's own last run. */
export const WATCH_LAST_RUN = 'Watch your last run again';

/** The filled key in Start's place that replays the team's run, when this browser has none of its own. */
export const WATCH_TEAM_RUN = 'Watch our team’s run';

/** The team's run key's second line: its scenario and turn count, each written only when the run names it. */
export function teamRunLine(o: { scenario?: string; turns?: number }): string {
  const turns = o.turns === undefined ? '' : countOf(o.turns, 'turn', 'turns');
  return [o.scenario, turns].filter(Boolean).join(', ');
}

/** The team's run key's spoken name: "Watch our team’s run: Mars Genesis, 6 turns". Plain spaces, as a name is matched. */
export function teamRunSpoken(o: { scenario?: string; turns?: number }): string {
  const turns = o.turns === undefined ? '' : `${o.turns} ${o.turns === 1 ? 'turn' : 'turns'}`;
  const about = [o.scenario, turns].filter(Boolean).join(', ');
  return about ? `${WATCH_TEAM_RUN}: ${about}` : WATCH_TEAM_RUN;
}

/** Said on Watch when the provider refused the key the visitor's run went out on. */
export const VISITOR_KEY_REFUSED = 'Your API key was refused by its provider.';
/** The refused-key alert's link, to the Settings field of the provider that refused the key. */
export const CHECK_KEY_IN_SETTINGS = 'Check it in Settings';
/** The link from Settings back to the Run tab, at the end of its tab row. */
export const BACK_TO_RUN = 'Back to Run';
/** The link under the key at the limit, to Settings' API key field. */
export const ADD_KEY_IN_SETTINGS = 'Add your API key in Settings';

/** Said above Start when the request did not reach the server. */
export const COULD_NOT_REACH = 'Could not reach the server. Check your connection and press Start again.';

/** Said above Start when the server answered that it is busy. */
export const SERVER_BUSY = 'The server is busy. Press Start again in a moment.';

/** Said above Start when every run slot on the server is in use. */
export const SLOTS_IN_USE = 'Every run slot on the server is in use. Press Start again in a minute.';

/** Said at the limit, in the replay key's place, when the saved-run list did not load. */
export const SAVED_RUNS_NOT_LOADED = 'Your saved runs did not load.';

/* Start on the Digital twin tab. No sentence here names an API key: a twin runs on the free runs or on the key the visitor holds. */

/** What Start starts on this tab, as a screen reader says it: "Start the digital twin of Maria Chen: 2 turns, about 1 minute". */
export const twinStarts = (subject: string): string => (subject ? `the digital twin of ${subject}` : 'the digital twin');

/** Above the inactive key until the twin has both its names. */
export const NAME_THE_TWIN = 'Name the subject and the change to start.';

/** Above the inactive key while the change has a name and no description, which the run is told. */
export const DESCRIBE_THE_CHANGE = 'Describe the change to start.';

/** Above the inactive key while the subject's facts are written as JSON that cannot be read, which the run would play without. */
export const PROFILE_NOT_JSON = 'Profile is not readable JSON. Correct it, or empty the field, to start.';
export const SIGNALS_NOT_JSON = 'Signals is not a readable JSON list. Correct it, or empty the field, to start.';

/** The key from the server's opening of the run until its answer, and the line above it. */
export const TWIN_RUNNING = 'Running…';
export const TWIN_ON_WATCH = 'Your digital twin is running. Its turns show on Watch.';

/** The key beside Start on this tab: it moves to the Turns field. */
export const SET_TURNS = 'Set turns';

/** After the day's count, before a twin on the host's keys; nothing while the saved-run list holds none. */
export const twinNoticeAfter = (hasSavedRun: boolean): string | null => (hasSavedRun ? 'After that, you can replay a saved run for free.' : null);

/** Under the reset time at the limit; nothing while the saved-run list holds none. */
export const twinLimitAfter = (hasSavedRun: boolean): string | null => (hasSavedRun ? 'Until then you can replay a saved run for free.' : null);

/** The link under the replay key at the limit. */
export const SAVED_RUNS_IN_LIBRARY = 'See the saved runs in Library';

/* The run of a twin's subject with no change, started from its Result on Watch (digital-twin/useBaselineStart.ts, drawn by TwinRunView.tsx). Who pays and how many free runs are left is said in Start's sentences above. */

/** The key on a twin's Result, and the keys that open the other run of the two. */
export const RUN_NO_CHANGE = 'Run the subject with no change';
export const OPEN_NO_CHANGE = 'Open the run with no change';
export const OPEN_WITH_CHANGE = 'Open the run with the change';

/** Before the day's count: this run takes one. */
export const TAKES_A_FREE_RUN = 'This uses one of today’s free runs.';

/** Under the key while the page is offline. */
export const NO_CHANGE_OFFLINE = 'You are offline. This key works when you are back online.';

/** Under the key when a press finds that run started, in another tab or before this page was opened. */
export const NO_CHANGE_UNDER_WAY = 'The run with no change is under way already. It shows here once it is saved. If it was stopped, press the key again.';

/** Said when a press finds that run saved: the page shows it. */
export const NO_CHANGE_SAVED = { title: 'It was run before', words: 'This is the saved run with no change. Nothing new was started.' } as const;

/** Under the key when a press brought no run, where Start's sentence says to press Start again. */
export const NO_CHANGE_REFUSED = {
  offline: 'The run with no change did not start: the server could not be reached. Check your connection and press the key again.',
  busy: 'The server is busy. Press the key again in a moment.',
  slots: 'Every run slot on the server is in use. Press the key again in a minute.',
  other: 'The run with no change did not start. Press the key again.',
} as const;

/** Under the inactive key where the run would be paid for in another way than the first one was: the two would not be alike. */
export const otherPayerLine = (first: WhoPays, now: WhoPays): string => {
  const was = { host: 'a free run', own: 'on your own API key', server: 'on this server’s API keys' } as const;
  const wouldBe = { host: 'be a free run', own: 'be on your own API key', server: 'be on this server’s API keys' } as const;
  return `The first run was ${was[first]}, and this one would ${wouldBe[now]}. The two have to be alike, so it cannot start.`;
};

/** The key beside it that asks for the list again. */
export const TRY_AGAIN = 'Try again';

/* How it works: the one card the header's key opens. */

/** The card's title, and the name of the header's key that opens it. */
export const HOW_IT_WORKS = 'How it works';

/** The card's key that closes it. */
export const CLOSE = 'Close';

/**
 * The card's six lines: the rules of a run. The fourth names the run's
 * turns and the scenario's word for a settlement; until the scenario has
 * loaded it reads "After the last turn" and "each side". The fifth says how
 * Watch plays a pair's run, turn by turn at the playhead's pace
 * (TURN_STEP_MS in hooks/useRunPlayhead.ts). The sixth says how
 * many leaders run at a time only where the server has said so: a figure it
 * has not sent is left out.
 */
export function howItWorksLines(o: { turns?: number; settlement?: string; batch?: number } = {}): string[] {
  const after = o.turns === undefined ? 'After the last turn' : `After turn${NBSP}${o.turns}`;
  const settlement = o.settlement?.trim().toLowerCase() || 'side';
  const atATime = o.batch === undefined ? '' : `, ${o.batch}${NBSP}at a time`;
  return [
    'Each leader follows its own orders, shown on its card. “See the full prompt” shows everything it was given.',
    'On each turn an AI leader reads the event and its departments’ reports, picks a bold or a safe option and writes why. Its rule is to take the bold option when that option’s chance reaches the leader’s bar, a number set by its personality. It breaks the rule only for a fact the odds leave out, and names that fact.',
    'Under each decision a sentence says whether it was the risky or the cautious choice, and whether it worked.',
    `${after} a verdict names the winner or a tie, says why, and scores each ${settlement} 0${NBSP}to${NBSP}10 for survival, prosperity, morale and innovation.`,
    `With two leaders, picking a winner is optional and changes nothing in the run. Watch plays the run one turn every 6${NBSP}seconds: each colony’s people move to their new places and its figures count to their new values, and the trace beside them lists each source, forged tool and decision as it comes. Press any of them, or a person, for the whole card. Pause holds a turn, the speed key plays from 0.5x to${NBSP}4x, and the verdict comes after the last turn.`,
    `With 3${NBSP}or more leaders, each runs the scenario on its own${atATime}. The report ranks them in quarters on morale, population and deaths, with no single winner.`,
  ];
}

/** The mark over each of the card's three drawings: together they show one sample turn. */
export const SAMPLE_TURN = 'Sample turn';

/** The sample turn's figures: the leader's bar, and the bold option's chance, which reaches it. */
export const SAMPLE_BAR = 36;
export const SAMPLE_CHANCE = 80;

/** The words on the first drawing. */
export const sampleBar = `Bar${NBSP}${SAMPLE_BAR}`;
export const sampleChance = `Chance${NBSP}${SAMPLE_CHANCE}`;

/** What came of the sample turn's decision, as Watch says it (shared/outcomeWords.ts). */
export const SAMPLE_STAMP = outcomeWords('risky_success');

/** The sample turn's four scores out of 10, in the order a verdict gives them. */
export const SAMPLE_SCORES = [
  ['Survival', 7],
  ['Prosperity', 6],
  ['Morale', 8],
  ['Innovation', 5],
] as const;

/** What each drawing says to a screen reader, in the order of their lines. */
export const DRAWING_ALT = {
  bar: `A sample turn: a bar set at ${SAMPLE_BAR} with a chance of ${SAMPLE_CHANCE}, which reaches it`,
  stamp: `What came of that turn’s decision: ${SAMPLE_STAMP}`,
  scores: `Four sample scores out of 10: ${SAMPLE_SCORES.map(([name, value]) => `${name.toLowerCase()} ${value}`).join(', ')}`,
} as const;

/* The scenario dropdown at the top of Run: one control that chooses the scenario on screen. */

/** The phone's own select's spoken name. */
export const SCENARIO_CONTROL = 'Scenario';

/** The key that opens the list from 600 px: its spoken name holds the scenario on screen. */
export const scenarioKeySpoken = (name: string): string => `Scenario: ${name}`;

/** The list's spoken name. */
export const SCENARIOS_LIST = 'Scenarios';

/** The group of scenarios compiled or stored in this browser, after the bundled ones. */
export const YOURS = 'Yours';

/** A choice in the phone's select: its name, then the one line its server sends, when it sends one. */
export const scenarioChoice = (name: string, line?: string): string => (line ? `${name} · ${line}` : name);

/** Said under the control while a chosen scenario loads. */
export const loadingScenario = (name: string): string => `Loading ${name}…`;

/** Said under the control when the switch to a chosen scenario failed. */
export const scenarioDidNotLoad = (name: string): string => `${name} did not load.`;

/** Said under the control when the list of scenarios did not load. */
export const SCENARIOS_DID_NOT_LOAD = 'The other scenarios did not load.';

/** Said under the control for a scenario chosen while the page is offline. */
export const CHOOSE_WHEN_ONLINE = 'You are offline. Choose it again when you are back online.';

/** The key on the prompt's last line that opens the prompt's full text. */
export const READ_WHOLE_SCENARIO = 'Read the whole scenario';

/** The key beside the scenario's name that goes to the brief. */
export const GO_WRITE = 'Write your own';

/** What the reader says its text is: a compiled scenario's brief, or the premise its file states. */
export const FROM_COMPILED_BRIEF = 'The brief this scenario was compiled from.';
export const FROM_SCENARIO_FILE = 'The premise, as the scenario’s file states it.';

/** The reader's link to a built-in scenario's file. */
export const FILE_ON_GITHUB = 'The file on GitHub';

/** The reader's key that opens the scenario's details: its source, its leaders, its recent runs and its launch recipe; a compiled scenario is renamed or deleted there. */
export const DETAILS = 'Details';
/** Said in the prompt's place on a scenario of Yours that has no brief and whose file states no premise. */
export const NO_PREMISE = 'The scenario’s file states no premise.';

/** A count of departments. */
export const departmentsLine = (n: number): string => countOf(n, 'department', 'departments');

/* Write your own scenario: the paste form, kept under Start. */

/** The paste form's heading. */
export const WRITE_YOUR_OWN = 'Write your own scenario';

/** The paste form's key on a run on the host's keys. */
export const GENERATE_AND_RUN = 'Generate and run';

/** Start's sentence while a draft of 200 characters or more waits in the paste form. */
export const heldDraft = (scenario: string): string =>
  `You have a draft brief in Make or choose a scenario. Compile it, or clear it to start ${scenario}.`;

/** The link to the draft, and the key that clears it. */
export const GO_TO_DRAFT = 'Go to your draft';
export const CLEAR_DRAFT = 'Clear your draft';

/** Start's sentence while an example the visitor picked, untouched, is in the brief. */
export const heldExample = (example: string, scenario: string): string =>
  `${example} is an example. Compile it to run it, or go back to ${scenario}.`;

/** Start's sentence while the picked example compiles. */
export const compilingExample = (example: string): string => `Compiling ${example}. Load it here when it is ready.`;

/** Start's sentence once what the brief made is ready; `made` is the new scenario's name. */
export const heldReady = (made: string): string => `${made} is ready. Load it to choose who leads and start it.`;

/** Start's sentence while the brief waits and no compile is left today. */
export const heldNoCompile = (scenario: string): string =>
  `No compile is left today. Go back to ${scenario} to start it.`;

/** The key that takes a picked example out of the brief. */
export const backTo = (scenario: string): string => `Back to ${scenario}`;

/** The link to the brief while it holds an example. */
export const GO_TO_BRIEF = 'Go to the brief';

/** The big key's words while the brief waits: its first line, then what it acts on. */
export const COMPILE = 'Compile';
/** The key's first line once the compiled scenario can be loaded. */
export const LOAD = 'Load';
/** The inactive key's word while the brief compiles. */
export const COMPILING = 'Compiling';
/** The inactive key's word while the compiled scenario loads. */
export const LOADING_IT = 'Loading';
/** The inactive key's word while a link or a PDF is read into the brief. */
export const READING = 'Reading';
/** Start's sentence while a link or a PDF is read into the brief. */
export const HELD_READING = 'Reading into the brief. Compile it once it is in.';
/** Start's sentence while the compiled scenario loads. */
export const HELD_LOADING = 'Loading the new scenario.';
/** What Compile acts on where the brief is the visitor's own draft. */
export const YOUR_BRIEF = 'your brief';

/* Make or choose a scenario: the loaded scenario, the examples and the compile's hint. */

/** Said under the section's heading while the brief shows the loaded scenario's own text. */
export const loadedShown = (scenario: string): string =>
  `${scenario} is loaded. The brief shows its text: Start runs it, and an edit makes it your draft.`;

/**
 * Said under the section's heading while the brief holds the visitor's
 * draft; the clause about the scenario's text shows only when it has one.
 */
export const loadedWithDraft = (scenario: string, hasText = true): string => (hasText
  ? `${scenario} is loaded. The brief holds your draft: Compile it, or clear it to show ${scenario}’s text.`
  : `${scenario} is loaded. The brief holds your draft: Compile it to make a scenario from it.`);

/** Said under the section's heading while the brief holds an example as it was picked. */
export const loadedWithExample = (scenario: string, example: string): string =>
  `The brief shows the example ${example}. Compile it to run it. ${scenario} stays loaded until then.`;

/** Said under the section's heading for a loaded scenario that has no brief and whose file states no premise. */
export const loadedNoText = (scenario: string): string =>
  `${scenario} is loaded. Its file states no premise, so the brief is empty.`;

/** The placeholder sentence the loading shape under the section's heading is drawn over; never shown. */
export const LOADED_LOADING = loadedShown(LOADING_NAME);

/** The Ready tab's sentence: the scenario Start runs. */
export const readyLoaded = (scenario: string): string => `${scenario} is the loaded scenario.`;

/** The Ready tab's key that opens the list of scenarios at the top of the page. */
export const CHOOSE_ANOTHER = 'Choose another scenario';

/** Said beside Undo once a chosen scenario's text took the place of a draft. */
export const replacedByScenario = (scenario: string): string => `Replaced your brief with ${scenario}’s text.`;

/** The optional input of the Write tab, its placeholder and the line under it that says what the compile does with it. */
export const DOMAIN_LABEL = 'Industry or domain (optional)';
export const DOMAIN_PLACEHOLDER = 'Shipping, hospital care, a Mars colony';
export const DOMAIN_HELP = 'The compile adds this to your brief as a hint when it drafts the scenario: its names, departments, metrics and kinds of event.';

/* The notes and the foot. */

/** Under the leaders' heading row. */
export const NOTE_FICTIONAL = 'Leaders are fictional characters.';

/** Above Start's notice. */
export const NOTE_AI = 'The leaders are AI agents. Everything they say is written by a language model and can be wrong.';

/** The written leader's prompt key. */
export const SEE_FULL_PROMPT = 'See the full prompt';

/** Copy for the read-only commander input dialog. */
export const FULL_PROMPT = {
  title: (name: string) => `${name}'s full prompt`,
  opening: 'Opening…',
  close: 'Close',
  lead: "Everything this leader is given, in three parts. Parts 1 and 2 are exactly what the model receives. Part 3 is a sample of a turn. The model's own hidden reasoning is not here, because Paracosm does not receive it.",
  sections: 'Prompt parts',
  system: '1. System prompt',
  systemNote: "The standing instructions the model reads first: the leader's orders and a description of its personality written from its six trait scores. A line that starts with ## marks a heading in that text.",
  systemNoteOther: "The standing instructions the model reads first: the leader's orders and a description of its personality. A line that starts with ## marks a heading in that text.",
  openingMessage: '2. Opening message',
  openingNote: 'Sent once, before turn 1. It says what the leader leads and repeats its personality as a decision style.',
  sample: '3. A sample turn',
  sampleNote: "The shape of what the leader receives each turn: the event, the department reports, the state, the options, and the leader's decision rule. The event and the reports are written during a run by other AI agents, so this sample marks where they go.",
  hexaco: 'HEXACO is a six-trait personality model: openness, conscientiousness, extraversion, agreeableness, emotionality and honesty-humility, each scored 0 to 1.',
  scoreLabel: (name: string, scores: string) => `${name}'s six scores: ${scores}`,
  speaks: (name: string, names: string) => `For ${name}: ${names}.`,
  middle: (name: string) => `For ${name}: every score is near the middle, so part 1 has no personality section.`,
  scoreRule: "Each score far from the middle adds one line to part 1's personality section.",
  twice: 'The leader hears about its personality twice, here and in the opening message. The two use different cut-offs, so a middling score can speak in one and stay quiet in the other.',
  barNote: "Bar: the chance at which this leader's rule says to take the bold option. The leader's personality sets it. The number here is the bar at the start of a run.",
  bar: (value: number) => `${value} in 100`,
  freeModel: 'Model on a free run:',
  ownModel: 'With your own API key, the model is the one chosen in Settings.',
  serverModel: 'On this server, the model is the one chosen in Settings.',
  notInRun: 'Paracosm writes new leaders for a run of this size, so this leader is not in the run Start launches. These are the words it gets in a run that includes it.',
  filled: 'This leader had no written orders, so Paracosm wrote these from its title and temperament.',
  loading: 'Loading the prompt',
  loaded: 'Prompt loaded',
  failed: 'The prompt did not load.',
  changed: 'The scenario has changed since this page loaded. Reload to read its leaders.',
  offline: 'You are offline. Try again when you are back online.',
  limited: 'Too many requests from this connection. Try again in a minute.',
  retry: 'Try again',
  trying: 'Trying…',
  reload: 'Reload',
} as const;
