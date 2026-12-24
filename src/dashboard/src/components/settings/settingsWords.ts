/**
 * What Settings says, as constants and as functions of what the page knows:
 * whose key a run uses, what a free run is held to, where a key goes, what
 * became of one taken away and what this browser keeps. Every figure is the server's own; a figure the
 * server has not given is left out of the sentence, never made up. Quotes and
 * apostrophes are curly, as on Run.
 *
 * @module paracosm/dashboard/settings/settingsWords
 */
import type { KeyName, Removal } from './useTabKeys.js';
import type { ModelTier } from './modelTiers.js';
import type { ModelPlace } from './runsOn.js';
import { countOf } from '../quickstart/first-screen/words.js';

/* The tab row. */

export const SETTINGS = 'Settings';
export const EVENT_LOG = 'Event log';
export const OFFLINE = 'You are offline';
export const SETTINGS_DID_NOT_LOAD = 'This server’s settings did not load.';
export const FREE_RUNS_USE_OURS = 'Free runs use our key';
export const NO_FREE_RUN_LEFT = 'No free run left today';
export const NO_KEY_NO_RUNS = 'No key, so runs cannot start';

/** What the next runs use, by who pays for them. A provider is named as its row names it. */
export const onYourKey = (provider: string): string => `Runs use your ${provider} key`;
export const refusedYourKey = (provider: string): string => `${provider} refused your key`;
/** On a key of the server's own, or, for a provider that takes none, on that provider alone. */
export const onServersKey = (provider: string, needsKey: boolean): string =>
  (needsKey ? `Runs use this server’s ${provider} key` : `Runs use ${provider}`);
/** On a model on a computer: this one, another by its host, or no place named where the page is not told. */
export const onLocalModel = (provider: string, place: ModelPlace): string =>
  (place === 'here' ? `Runs use ${provider} on this computer` : place === 'variable' ? `Runs use ${provider}` : `Runs use ${provider} at ${place.host}`);

/* API keys. */

export const API_KEYS = 'API keys';
export const IN_USE = 'In use';
export const NOT_ADDED = 'Not added';
export const SERVER_HAS_ONE = 'This server has one';
export const REMOVE_ALL_KEYS = 'Remove all keys';
export const KEY_STORY = 'What happens to my key';
export const RUN_IT_YOURSELF = 'Run it yourself';

/** Said beside a field that holds a mask, and beside OpenAI's when the key is Anthropic's. */
export const MASKED_KEY = 'This is a masked key. Paste the whole key.';
export const ANTHROPIC_KEY_HERE = 'This looks like an Anthropic key. Paste it under Anthropic.';

export const COPY_REFUSED = 'Not copied. Press Show and copy it by hand.';

/** The free runs a day and what each is held to, as far as the server has said. */
export interface FreeRunFacts {
  /** Free runs a day for this internet address; undefined for no limit and for one the page could not read. */
  aDay?: number;
  turns?: number;
  people?: number;
  /** Set while no free run is left today: when they return, in the visitor's own zone. */
  spent?: { returnAt?: string; everyones?: boolean };
}

const joined = (parts: readonly string[]): string => parts.join(' and ');

/** The sentence under API keys while a visitor of the hosted demo has given no key: the free runs first, then what a key changes. */
export function freeRunsSentence({ aDay, turns, people, spent }: FreeRunFacts): string {
  if (spent) {
    const none = spent.everyones ? 'The demo’s free runs for today are used up.' : 'No free run is left today.';
    return `${none}${spent.returnAt ? ` They return at ${spent.returnAt}.` : ''} A key of your own starts a run now.`;
  }
  const runs = aDay === undefined ? 'free runs use ours' : `${countOf(aDay, 'free run', 'free runs')} a day ${aDay === 1 ? 'uses' : 'use'} ours`;
  const held = [
    ...(turns === undefined ? [] : [countOf(turns, 'turn', 'turns')]),
    ...(people === undefined ? [] : [countOf(people, 'person', 'people')]),
  ];
  const limits = (aDay === undefined ? 0 : 1) + (held.length > 0 ? 1 : 0);
  const lifts = limits === 2 ? ' lifts both limits, and' : limits === 1 ? ' lifts the limit, and' : ' works too, and';
  return `You can try Paracosm with no key: ${runs}${held.length > 0 ? `, up to ${joined(held)} each` : ''}. A key of your own${lifts} your provider bills you.`;
}

export const OWN_KEY_SENTENCE = 'Your runs and chats use your own key, with no daily limit. Your provider bills you.';
/** While the provider of the key in use refuses it: on the hosted demo the free runs are the other way on. */
export const REFUSED_SENTENCE = 'Runs and chats stop until you replace this key, or remove it and use the free runs.';
export const REFUSED_ON_OWN_SERVER = 'Runs and chats stop until you replace this key or remove it.';
export const ENV_SENTENCE = 'This server reads keys from its .env file. A key you add here is used in this tab instead.';
export const NO_KEY_ANYWHERE = 'No key is set, so a run cannot start. Add a key here, or run a model on this computer.';

/** The sentence on where a key is kept, which stands whatever else is shut: the tab, or the page where the browser stores nothing. */
export const keptWords = (stored: boolean): string => (stored
  ? 'This browser tab keeps your key until you close it.'
  : 'This browser could not store your key, so this page keeps it until it reloads.');

/**
 * The rest of what happens to a key, sentence by sentence: the server it is
 * sent to, for how long, and what to do about it. The server is nobody's by
 * name until it has said whether it is the hosted demo.
 */
export function keyStory({ hosted, idleMinutes }: { hosted?: boolean; idleMinutes?: number }): string {
  const server = hosted === undefined ? 'the server' : hosted ? 'our server' : 'this server';
  return [
    `We send your key to ${server} for each run and chat you start.`,
    ...(idleMinutes === undefined ? [] : [
      `It stays in ${server}’s memory while they are in use, for ${idleMinutes} minutes at most after you stop, and is never written to disk or to a log.`,
    ]),
    'Use a separate key with a spending limit, and delete it at your provider when you are done.',
    ...(hosted ? ['Or run Paracosm on your own computer, and your key never leaves it.'] : []),
  ].join(' ');
}

export const setLimitAt = (provider: string): string => `Set a limit at ${provider}`;
export const checkItAt = (provider: string): string => `Check it at ${provider}`;
export const refusedKey = (provider: string): string => `${provider} refused this key.`;
/** Said once the provider in use changes, from what the runs use then: "Runs now use your Anthropic key." */
export const runsNow = (use: string): string => `${use.replace(/^Runs use/, 'Runs now use')}.`;

/** A key as its row shows it: its prefix where it has the common one, twelve dots, and its last four characters where it is long enough to keep the rest unknown. */
export function maskedKey(key: string): string {
  return `${key.startsWith('sk-') ? 'sk-' : ''}${'•'.repeat(12)}${lastFour(key) ?? ''}`;
}

/** A key's last four characters; undefined for one so short that four would give most of it away. */
const lastFour = (key: string): string | undefined => (key.length >= 12 ? key.slice(-4) : undefined);

/** The masked key as a screen reader says it: "OpenAI key ending in w7Qd". */
export function maskedKeySpoken(name: string, key: string): string {
  const end = lastFour(key);
  return end ? `${name} key ending in ${end}` : `${name} key`;
}

/** Said once a key is saved: where it is, then what it changes. */
export function keySaved(name: string, stored: boolean, then: string): string {
  const where = stored
    ? `${name} key saved in this tab.`
    : `${name} key kept until this page reloads: the browser could not store it.`;
  return then ? `${where} ${then}` : where;
}
export const NEXT_USES_IT = 'Your next run or chat uses it.';
export const NEXT_RUN_USES_IT = 'Your next run uses it.';

/** The question a key's row asks before the key goes, in two parts: what goes, and what that stops. */
export const askRemove = (name: string): { what: string; stops: string } =>
  ({ what: `Remove this ${name} key?`, stops: 'A run or a chat that uses it stops.' });
export const askRemoveAll = (count: number): { what: string; stops: string } =>
  ({ what: `Remove all ${count} keys?`, stops: 'A run or a chat that uses one stops.' });

/** What the runs use once a key is gone, where nobody's key is left and where the free runs are the way on. */
export const FREE_RUNS_AGAIN = 'Free runs use our key again.';
export const NO_KEY_IS_SET = 'No key is set, so a run cannot start.';

/** What became of the last keys taken away: gone from the tab at once, and let go by the server when it answers. `then` says what the runs use from there. */
export function removedWords({ names, server }: Pick<Removal, 'names' | 'server'>, then = ''): string {
  const [Key, them] = names.length === 1 ? ['Key', 'the key'] : ['Keys', 'the keys'];
  if (server === 'asked') return 'Removed from this tab.';
  if (server === 'failed') return 'Removed from this tab. The server did not answer.';
  if (server === 'offline') return `You are offline. The server lets go of ${them} when you are back online.`;
  return then ? `${Key} removed. ${then}` : `${Key} removed.`;
}

/* The provider a run goes to, on a server of one's own. */

export const ANOTHER_PROVIDER = 'Another provider';
export const CHOOSE_ONE = 'Choose one';
export const PROVIDERS_DID_NOT_LOAD = 'This server’s other providers did not load.';
export const MODEL_FIELD = 'Model';
export const ADDRESS_FIELD = 'Address';
/** A provider that runs on the computer the server runs on, as its row names it: "Ollama (this computer)". */
export const onThisComputer = (label: string): string => `${label} (this computer)`;
/** Said under Address for what is typed there that is no address. */
export const ADDRESS_FORM = 'Write it as http://localhost:11434.';
/** Under an empty Address: where the calls go then. */
export const emptyAddress = (variable: string, fallback: string): string => `Empty: ${variable} in this server’s .env, else ${fallback}.`;
export const PULL_FIRST = 'Pull it first:';
/** Under Model, on a provider that is not on this computer: what the field does, and what an empty one means. */
export const everyRoleRunsOnIt = (fallback?: string): string => `Every role runs on this model.${fallback ? ` Empty: ${fallback}.` : ''}`;

/** Where another provider's key is read from, and whether it is there. */
export const readsKeyFrom = (label: string, variable: string, set: boolean): string =>
  `${label} reads its key from ${variable} in this server’s .env, which is ${set ? 'set' : 'not set'}.`;
export const takesNoKey = (label: string): string => `${label} needs no key here.`;

/** In place of what happens to a key, while the runs use a model on a computer: no key goes anywhere, and where the prompts go. */
export function needsNoKey(label: string, place: ModelPlace, { variable, fallback }: { variable: string; fallback: string }): string {
  const prompts = place === 'here' ? 'With web search off, nothing leaves this computer.'
    : place === 'variable' ? `Prompts go to ${variable} in this server’s .env, else ${fallback}.`
      : `Prompts go to ${place.host}.`;
  return `${label} needs no key. ${prompts}`;
}

/* Models and cost. */

export const MODELS_AND_COST = 'Models and cost';
export const COST_AND_QUALITY = 'Cost and quality';
export const RUN_ON_SCREEN_COST = 'The run on screen cost';
export const NOT_COUNTED = 'not counted';
export const NO_VERDICT = 'No verdict';
export const CHANGED = 'Changed';
export const PUT_BACK = 'Put back';
export const FREE_RUN_MODELS = 'Free runs use these. Add a key to choose.';
export const BILLS_NOTHING = 'A model on this computer bills nothing';
export const PRICES_ARE = 'In and out in USD per 1M tokens';
export const HOLDS_FROM_NEXT = 'A change holds from your next run.';
export const RUNS_ON_LEADERS_MODEL = 'Runs on the Leaders’ model';

/** Each role of a run by the name Run gives it, with its work in a few words. */
export const ROLE_WORDS: Readonly<Record<ModelTier | 'verdict', { name: string; does: string }>> = {
  departments: { name: 'Departments', does: 'Write and test the tools' },
  commander: { name: 'Leaders', does: 'Decide each turn' },
  director: { name: 'Event director', does: 'Writes each turn’s events' },
  judge: { name: 'Judge', does: 'Checks each tool’s code' },
  agentReactions: { name: 'Reactions', does: 'Each person’s words' },
  verdict: { name: 'Verdict', does: 'Compares the leaders' },
};

/** Said in the row of a role whose saved model its provider does not list. */
export const notOfferedWords = (saved: string, used: string): string => `${saved} is not offered here. This role uses ${used}.`;

/** Said once a cost choice is made: how many roles it moved to another model. */
export const rolesMoved = (choice: string, count: number): string =>
  `${choice}: ${count === 0 ? 'no role' : count === 1 ? '1 role' : `${count} roles`} changed.`;

/** In place of a model's name, for a provider whose default the server did not name. */
export const DEFAULT_MODEL = 'Its default model';

/** Under the choices while every role runs on one model: the one named, or the provider's own default. */
export const oneModelWords = (provider: string, named: boolean): string =>
  (named ? `Every role runs on the model you named for ${provider}.` : `Every role runs on ${provider}’s default model.`);

/* Web search. */

export const WEB_SEARCH = 'Web search';
export const SEARCH_DOES = 'Departments look up sources on the web while a run plays.';
export const SEARCH_BILLED = 'Your search service bills you for them.';
export const SEARCH_NEEDS_KEY = 'It needs a Serper, Tavily or Firecrawl key.';
export const SEARCH_FREE = 'Free runs use the scenario’s own sources.';
export const SEARCH_NEVER = 'Deterministic first never searches.';
export const SEARCH_ON_NEXT = 'Web search is on for your next run.';
export const ADD_SEARCH_KEY = 'Add a search key';

/** Names in one line: "Tavily, Firecrawl and Cohere". */
export function listed(names: readonly string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The services a search key is for: what each does and where a key is made, read at their own pages on 24 December 2026. */
export const SEARCH_SERVICES: ReadonlyArray<{ name: Extract<KeyName, 'serper' | 'tavily' | 'firecrawl' | 'cohere'>; label: string; does: string; keys: string }> = [
  { name: 'serper', label: 'Serper', does: 'Google results', keys: 'https://serper.dev/signup' },
  { name: 'tavily', label: 'Tavily', does: 'Search results', keys: 'https://app.tavily.com' },
  { name: 'firecrawl', label: 'Firecrawl', does: 'Reads whole pages', keys: 'https://www.firecrawl.dev/app/api-keys' },
  { name: 'cohere', label: 'Cohere', does: 'Ranks what the others find', keys: 'https://dashboard.cohere.com/api-keys' },
];

/* Stored data. */

export const STORED_DATA = 'Stored data';
export const RUNS_KEPT = 'Runs kept in this browser';
export const OPEN_LIBRARY = 'Open Library';
export const RUN_ON_SCREEN = 'The run on screen';
export const CLEAR = 'Clear';
export const CLEARED = 'Cleared.';
/** Where the browser blocks this site's storage. */
export const KEEPS_NOTHING = 'This browser keeps nothing for this site.';
export const OUT_OF_ROOM = 'This browser is out of room, so your last run was not kept.';
export const OLDEST_GOES = 'The oldest goes when you finish another.';
export const noneKept = (cap: number): string => `None yet. The last ${cap} runs you finish are kept here.`;
/** The runs kept, out of how many the browser keeps, and the room they take: "5 of 5 · 3.1 MB". */
export const keptAmount = (count: number, cap: number, size: string): string => `${count} of ${cap} · ${size}`;

/** The server a visitor's runs are on: ours on the hosted demo, the reader's own on theirs, and nobody's by name until it has said which. */
export type ServerWords = 'our server' | 'this server' | 'the server';
export const serverWords = (hosted: boolean | undefined): ServerWords => (hosted === undefined ? 'the server' : hosted ? 'our server' : 'this server');

/** The question before the kept runs go, for one run or for several: what goes, then what stays. */
export const askClearKept = (count: number, server: ServerWords): { what: string; stops: string } => ({
  what: count === 1 ? 'Clear the run kept in this browser?' : `Clear the ${count} runs kept in this browser?`,
  stops: `Runs saved on ${server} stay in Library.`,
});
/** The answer that clears them, with their number, and the one that keeps them. */
export const clearKept = (count: number): string => `Clear ${countOf(count, 'run', 'runs')}`;
export const keepKept = (count: number): string => (count === 1 ? 'Keep it' : 'Keep them');

/** The run on screen by its name and turn: "Mars Genesis, turn 6 of 6", and its name alone until a turn begins. */
export const runNamed = ({ name, turn, turns }: { name: string; turn: number; turns: number }): string =>
  (turn > 0 ? `${name}, turn ${turn} of ${Math.max(turn, turns)}` : name);
export const nothingOnScreen = (server: ServerWords): string => `Nothing on screen. Clear also lets go of a run ${server} holds for you.`;
export const ASK_CLEAR_RUN = { what: 'Clear the run on screen?', stops: 'A run that is playing stops. A finished run stays in Library.' };

/** What became of a run cleared here: gone from the page at once, and let go by the server when it answers. */
export function clearedWords(server: 'asked' | 'done' | 'failed' | 'offline'): string {
  if (server === 'asked') return 'Cleared here.';
  if (server === 'failed') return 'Cleared here. The server did not answer.';
  if (server === 'offline') return 'Cleared here. The server lets go of it when you are back online.';
  return CLEARED;
}

/* The server's admin token. */

export const ADMIN_TOKEN = 'Admin token';
export const NO_TOKEN = 'None saved. For the person who runs this server.';
export const TOKEN_SAVED = 'Saved in this browser. It is not shown back.';
export const TOKEN_HELD = 'Kept until this page reloads: the browser could not store it.';
export const TOKEN_REFUSED = 'The server refused this token, so it was removed. Enter it again.';
export const ASK_REMOVE_TOKEN = {
  what: 'Remove the admin token?',
  stops: 'Saving to this server’s disk, deleting its data, and renaming or deleting a scenario need it.',
};

export const DELETE_SERVER_DATA = 'Delete server data';
export const SERVER_DATA_IS = 'Every visitor’s runs, saved replays and files.';
export const ASK_DELETE_SERVER_DATA = {
  what: 'Delete every run, saved replay and run file on this server, for every visitor?',
  stops: 'A run that is playing goes on. This cannot be undone.',
};

/* The run form, until Run can do all it does. */

export const RUN_FORM = 'Set up a run here';
export const RUN_FORM_HOLDS = 'The scenario, its leaders, the turns and the seed.';
