/**
 * A run's result in words: who won and by how much, why, what each turn held
 * and who led on what.
 *
 * Every sentence is made by rule from the run's own figures and its recorded
 * outcomes (runResult.ts), and no model is asked. A sentence says that a plan
 * cost or added something only where the run recorded it as that plan's
 * outcome; anywhere else it says what happened and claims no cause.
 *
 * @module paracosm/dashboard/result/resultWords
 */
import type { ScenarioHeaderMetric } from '../../hooks/useScenario';
import {
  SIDES, endGap, lastTogether, leadOf, otherSide, valuesAt,
  type PlanEffect, type ResultFigure, type ResultPlan, type ResultTurn, type RunResult, type Side,
} from './runResult';

/** The scenario's own words, plain ones where it gives none. */
export interface ResultNouns {
  /** What a leader runs: "colony", "lab", "clinic". */
  settlement: string;
  /** Who lives there: "colonists", "researchers". */
  people: string;
}

export const PLAIN_NOUNS: ResultNouns = { settlement: 'colony', people: 'people' };

/** "Aria Chen’s". */
export const possessive = (name: string): string => `${name}’s`;

/** "a", "a and b", "a, b and c". */
export function listed(words: readonly string[]): string {
  return words.length < 2 ? words[0] ?? '' : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

const NUMBERS = ['', 'once', 'twice', 'three times', 'four times', 'five times'];

/** A name's own capitals stay ("HbA1c", "BMI"); a word that is only a heading's reads as an ordinary one. */
const lower = (label: string): string =>
  label.split(' ').map(word => (/^[A-Z][a-z]+(?:[-'’][a-z]+)*$/.test(word) ? word.toLowerCase() : word)).join(' ');

/** A figure's name inside a sentence: "food", "modules", and the scenario's word for its people. */
export function figureNoun(figure: Pick<ResultFigure, 'metric' | 'label'>, nouns: ResultNouns = PLAIN_NOUNS): string {
  return figure.metric.id === 'population' ? nouns.people.toLowerCase() : lower(figure.label);
}

/** A name's head and what hangs on it: "sessions" and " a week", "share" and " of users", "power" and " (kW)". */
const headOf = (name: string): readonly [head: string, rest: string] => {
  const rest = /\s+(?:(?:a|an|at|by|for|from|in|of|on|per|to|with|without)\s|\().*$/i.exec(name)?.[0] ?? '';
  return [name.slice(0, name.length - rest.length), rest];
};

/** Names that end in s and stand for one thing: "readiness", "status", "analysis", "logistics". */
const ONE_THING = /(?:ss|us|is|ics|\b(?:bias|canvas|chaos|gas|lens|news|series))$/i;

/** Whether a name is of many things: "modules", "sessions a week", "people". */
export function isMany(name: string): boolean {
  const [head] = headOf(name);
  return /s$/i.test(head) && !ONE_THING.test(head) || /\bpeople$/i.test(head);
}

/** The same name for one of them: "module", "session a week", "person". */
const oneOf = (name: string): string => {
  if (!isMany(name)) return name;
  const [head, rest] = headOf(name);
  const one = /people$/i.test(head) ? head.replace(/people$/i, 'person')
    : /ies$/i.test(head) ? head.replace(/ies$/i, 'y') : head.replace(/(?<=ss|sh|ch|x)es$|s$/i, '');
  return `${one}${rest}`;
};

/** So many of something: "38 colonists", "1 module". */
const counted = (number: string, noun: string): string => `${number} ${number === '1' ? oneOf(noun) : noun}`;

/** A unit that is a word of its own, "months"; a sign or a symbol ("kW", "ms") is not. */
const isWord = (unit: string): boolean => /^(?:days|[a-z]{4,}s)$/.test(unit);

/** A unit after a number: "months", and "month" after 1. */
const unitAfter = (number: string, unit: string): string => (number === '1' && isWord(unit) ? oneOf(unit) : unit);

const COMPACT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

/**
 * A number as a sentence writes it, without its sign: whole from 10 up, one
 * decimal from 1, and under 1 two digits that say something, since a score
 * can run from 0 to 1: "43", "9.7", "0.84", "0.042". Six figures and more
 * are written short: "6.1M".
 */
export function plainNumber(value: number): string {
  const size = Math.abs(value);
  if (size >= 100_000) return COMPACT.format(size);
  if (size < 1) return size.toLocaleString('en-US', { maximumSignificantDigits: 2 });
  return size.toLocaleString('en-US', { maximumFractionDigits: size >= 10 ? 0 : 1 });
}

/** The same with its sign, for a figure that can fall under 0: "−3". */
const signed = (value: number): string => `${value < 0 && plainNumber(value) !== '0' ? '−' : ''}${plainNumber(value)}`;

/** Units that say nothing beside a figure's name. */
const SILENT = new Set(['', '%', 'frac', 'score', 'people']);

const isPercent = (metric: ScenarioHeaderMetric): boolean => metric.format === 'percent';

/** A value with its unit and no name: "43 months", "99%", "15". */
export function valueWords(value: number | undefined, metric: ScenarioHeaderMetric): string {
  if (value === undefined) return 'n/a';
  const number = signed(value);
  if (metric.format === 'percent' || metric.unit === '%') return `${number}%`;
  return metric.unit && !SILENT.has(metric.unit) ? `${number}\u00a0${unitAfter(number, metric.unit)}` : number;
}

/** A figure whose name opens with its own unit: "Sessions a Week" in sessions, "Minutes to a First Result" in min. */
function namesItsUnit({ metric, label }: Pick<ResultFigure, 'metric' | 'label'>): boolean {
  const unit = metric.unit?.toLowerCase() ?? '';
  return unit.length > 2 && label.toLowerCase().startsWith(unit);
}

/** An amount of a figure: "7 months of food", "12 points of morale", "2.7 modules", "3 colonists". */
export function amountWords(amount: number, figure: Pick<ResultFigure, 'metric' | 'label'>, nouns: ResultNouns = PLAIN_NOUNS): string {
  const noun = figureNoun(figure, nouns);
  const number = plainNumber(amount);
  const { metric } = figure;
  if (metric.id === 'population' || namesItsUnit(figure)) return counted(number, noun);
  if (isPercent(metric) || metric.unit === '%') return `${counted(number, 'points')} of ${noun}`;
  if (metric.unit && !SILENT.has(metric.unit)) return `${number} ${unitAfter(number, metric.unit)} of ${noun}`;
  return isMany(noun) ? counted(number, noun) : `${counted(number, 'points')} of ${noun}`;
}

/** Where a figure stands: "38 colonists", "94% morale", "12 months of food", "science at 60". */
export function levelWords(value: number, figure: Pick<ResultFigure, 'metric' | 'label'>, nouns: ResultNouns = PLAIN_NOUNS): string {
  const noun = figureNoun(figure, nouns);
  const number = signed(value);
  const { metric } = figure;
  if (metric.id === 'population' || namesItsUnit(figure)) return counted(number, noun);
  if (isPercent(metric) || metric.unit === '%') return `${number}% ${noun}`;
  if (metric.unit && !SILENT.has(metric.unit)) return `${number} ${unitAfter(number, metric.unit)} of ${noun}`;
  return isMany(noun) ? counted(number, noun) : `${noun} at ${number}`;
}

const capital = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

/** A figure's heading over its chart, its unit said once: "Months of food", "Power, kW", "Morale, %", "Modules". */
export function figureTitle(figure: Pick<ResultFigure, 'metric' | 'label'>, nouns: ResultNouns = PLAIN_NOUNS): string {
  const { metric, label } = figure;
  if (metric.id === 'population') return capital(nouns.people.toLowerCase());
  const unit = isPercent(metric) ? '%' : metric.unit ?? '';
  if (unit !== '%' && SILENT.has(unit) || namesItsUnit(figure)) return label;
  // A unit that is a word of its own ("months") leads; a sign or a symbol follows the name.
  return /^[a-z]{4,}s$/.test(unit) ? `${capital(unit)} of ${figureNoun(figure, nouns)}` : `${label}, ${unit}`;
}

/** The most values a chart's spoken words list for a leader: a longer run says its first and its last. */
const SPOKEN = 12;

/** A chart in words, for a reader who hears it: each leader's values turn by turn, and who went ahead when. */
export function chartWords(figure: ResultFigure, names: readonly [string, string], nouns: ResultNouns = PLAIN_NOUNS, alone = false): string {
  const heard: readonly Side[] = alone ? [0] : SIDES;
  // Every list opens on one turn, the start where anybody recorded it, so that a turn is heard at one place in each.
  const from = figure.turns.findIndex((turn, i) => turn > 0 || heard.some(side => figure.values[side][i] !== undefined));
  const series = (side: Side): string => {
    const all = figure.values[side];
    const known = all.filter((value): value is number => value !== undefined);
    if (known.length === 0) return `${names[side]}: not recorded.`;
    // A turn with nothing recorded says so in its place, or the values after it are heard a turn early.
    const spoken = all.slice(from, all.findLastIndex(value => value !== undefined) + 1);
    const missed = spoken.filter(value => value === undefined).length;
    const said = spoken.length <= SPOKEN ? spoken.map(value => (value === undefined ? 'not recorded' : signed(value))).join(', ')
      : `from ${signed(known[0])} to ${signed(known[known.length - 1])}${missed > 0 ? `, with ${missed} ${missed === 1 ? 'turn' : 'turns'} not recorded` : ''}`;
    return `${names[side]}: ${said}.`;
  };
  const turned = !alone && leadChange(figure);
  return [
    `${figureTitle(figure, nouns)}, turn by turn.`,
    ...heard.map(series),
    turned ? `${names[turned.side]} goes ahead at turn ${turned.turn}.` : '',
  ].filter(Boolean).join(' ');
}

/** The turn from which one leader led to the end, where the other led or the two were level before it; null where nobody caught up. */
export function leadChange(figure: ResultFigure): { side: Side; turn: number } | null {
  if ((figure.ahead !== 0 && figure.ahead !== 1) || figure.since === null) return null;
  const first = figure.turns.find((turn, i) => turn > 0 && figure.led[i] !== null);
  return first !== undefined && figure.since > first ? { side: figure.ahead, turn: figure.since } : null;
}

/** How a leader's plan came out: "Risky choice, it failed." */
export function planWords(plan: ResultPlan): string {
  const kind = plan.risky === null ? 'The choice' : plan.risky ? 'Risky choice' : 'Cautious choice';
  if (plan.worked === null) return plan.risky === null ? '' : `${kind}.`;
  return `${kind}${plan.risky === null ? '' : ', it'} ${plan.worked ? 'worked' : 'failed'}.`;
}

/** Under this share of the larger value, the widest lead of a winner is a narrow one. */
const NARROW = 0.1;

/** How far the winner is ahead on a figure, as a headline says it after the name; null where no figure says it. */
function howFar(figure: ResultFigure, winner: Side, nouns: ResultNouns): string | null {
  const values = valuesAt(figure);
  const [won, lost] = [values[winner], values[otherSide(winner)]];
  if (won === undefined || lost === undefined || figure.ahead !== winner) return null;
  const noun = figureNoun(figure, nouns);
  if (won < 0 || lost < 0 || lost === 0) return `wins, ahead on ${noun}`;
  if (endGap(figure) < NARROW) return 'wins narrowly';
  const ratio = won / lost;
  const percent = isPercent(figure.metric) || figure.metric.unit === '%';
  if (figure.better === 'lower') {
    if (ratio < 0.5) return `wins with less than half the ${noun}`;
    return percent ? `wins, ${plainNumber(lost - won)} points lower on ${noun}` : `wins, ${Math.round((1 - ratio) * 100)}% lower on ${noun}`;
  }
  if (ratio > 10) return `wins with more than ten times the ${noun}`;
  const whole = Math.round(ratio);
  if (whole >= 2 && whole <= 5 && Math.abs(ratio - whole) < 0.05) return `wins with ${NUMBERS[whole]} the ${noun}`;
  if (ratio > 2) return `wins with more than ${NUMBERS[Math.min(5, Math.floor(ratio))]} the ${noun}`;
  if (ratio >= 1.9) return `wins with almost twice the ${noun}`;
  if (percent) return `wins, ${plainNumber(won - lost)} points ahead on ${noun}`;
  return `wins, ${Math.round((ratio - 1) * 100)}% ahead on ${noun}`;
}

/** Two values of a figure, their unit said once: "27 months to 17", "88% to 76%". */
function valuePair(values: readonly [number | undefined, number | undefined], metric: ScenarioHeaderMetric): string {
  const second = valueWords(values[1], metric);
  return `${valueWords(values[0], metric)} to ${values[1] === undefined || second.endsWith('%') ? second : signed(values[1])}`;
}

/** The same distance as a statement about a run nobody judged, or one still playing: "has more than twice the food", "is ahead on science, 18 to 12". */
function holds(figure: ResultFigure, side: Side, nouns: ResultNouns, playing: boolean): string {
  const values = valuesAt(figure);
  const said = howFar(figure, side, nouns);
  if (said?.startsWith('wins with ')) return `${playing ? 'has' : 'ended with'} ${said.slice('wins with '.length)}`;
  return `${playing ? 'is' : 'ended'} ahead on ${figureNoun(figure, nouns)}, ${valuePair([values[side], values[otherSide(side)]], figure.metric)}`;
}

/** Where the run stands, for its headline. */
export type ResultState =
  /** `clear`: the judge's own scores put the winner well ahead, however close the figures are. */
  | { kind: 'judged'; winner: Side | null; clear?: boolean }
  /** The run ended and no verdict came. */
  | { kind: 'unjudged' }
  /** The run is over and the judge is reading it. */
  | { kind: 'judging' }
  /** A run that went on from a turn of an earlier one under one leader: nobody judges it. */
  | { kind: 'again'; leader: string }
  /** The run plays, or stopped before its end: the newest turn whole, 0 while the first is under way. */
  | { kind: 'playing'; turn: number }
  | { kind: 'stopped'; turn: number };

/**
 * The result in one line: "Dietrich Voss wins with more than twice the food".
 * It names the winner, how much and in what, on the figure the winner leads
 * by most (`storyFigure`).
 */
export function headline(result: RunResult, state: ResultState, figure: ResultFigure | null, nouns: ResultNouns = PLAIN_NOUNS): string {
  const { names } = result;
  if (result.alone) return aloneHeadline(result, state, nouns);
  if (state.kind === 'judged') {
    if (state.winner === null) return `${names[0]} and ${names[1]} tie`;
    const far = figure && howFar(figure, state.winner, nouns);
    return `${names[state.winner]} ${far === null || far === 'wins narrowly' && state.clear ? 'wins on the judge’s scores' : far}`;
  }
  if (state.kind === 'unjudged') return 'No verdict came back for this run';
  if (state.kind === 'again') return `${possessive(state.leader)} ${nouns.settlement}, run again`;
  if (state.kind === 'playing' && state.turn === 0) return 'Turn 1 is under way';
  if (state.kind === 'judging') return 'The verdict is on its way';
  const after = state.kind === 'stopped' ? `The run stopped at turn ${state.turn}` : `After turn ${state.turn}`;
  if (state.kind === 'stopped') return after;
  if (figure?.ahead === 0 || figure?.ahead === 1) return `${after}, ${names[figure.ahead]} ${holds(figure, figure.ahead, nouns, true)}`;
  // With nothing both have recorded there is nothing to compare, and level is not what that is.
  return figure?.ahead === 'level' ? `${after}, the two are level` : after;
}

function aloneHeadline(result: RunResult, state: ResultState, nouns: ResultNouns): string {
  const whose = `${possessive(result.names[0])} ${nouns.settlement}`;
  const people = result.figures.find(figure => figure.metric.id === 'population');
  const first = result.figures.find(figure => figure !== people);
  const said = [people && valuesAt(people, people.turns.at(-1))[0], first && valuesAt(first, first.turns.at(-1))[0]];
  const parts = [
    said[0] === undefined ? '' : counted(plainNumber(said[0]), nouns.people.toLowerCase()),
    first && said[1] !== undefined ? levelWords(said[1], first, nouns) : '',
  ].filter(Boolean);
  const verb = state.kind === 'playing' ? 'has' : state.kind === 'stopped' ? 'stopped with' : 'ends with';
  return parts.length > 0 ? `${whose} ${verb} ${listed(parts)}` : `${whose}, turn by turn`;
}

/** The plans one leader made up to a turn, and how many of them were risks. */
export function risksOf(result: RunResult, side: Side, upTo = Number.POSITIVE_INFINITY): { plans: number; risks: number; worked: number } {
  const plans = result.turns.filter(turn => turn.turn <= upTo).flatMap(turn => turn.sides[side].plans).filter(plan => plan.risky !== null);
  return { plans: plans.length, risks: plans.filter(plan => plan.risky).length, worked: plans.filter(plan => plan.worked).length };
}

const effectOn = (plan: ResultPlan, id: string, good: boolean): PlanEffect | undefined =>
  plan.effects.find(effect => effect.id === id && effect.good === good);

/** What both leaders began with: "Both began with the same 30 colonists.", and "Both began with the same patient." where that is one. */
export function beganWith(count: number, nouns: ResultNouns): string {
  const people = nouns.people.toLowerCase();
  return `Both began with the same ${count === 1 ? oneOf(people) : `${plainNumber(count)} ${people}`}.`;
}

const kindOf = (plan: ResultPlan): string => (plan.risky === null ? 'a plan' : plan.risky ? 'a risky plan' : 'a cautious plan');

/**
 * Why, in one to three short sentences: what both began with, what happened on
 * the figure at the turn from which the winner led for good, and how the two
 * leaders chose. A cost or a gain is a plan's own only where the run recorded
 * it as the plan's outcome.
 */
export function reason(result: RunResult, state: ResultState, figure: ResultFigure | null, nouns: ResultNouns = PLAIN_NOUNS): string[] {
  if (result.alone) return aloneReason(result, nouns);
  const { names } = result;
  const said: string[] = [];
  if (result.startedWith !== null) said.push(beganWith(result.startedWith, nouns));
  // Nothing has been compared before the first turn has ended.
  if (state.kind === 'playing' && state.turn === 0) return said;
  const winner = state.kind === 'judged' ? state.winner : figure?.ahead === 0 || figure?.ahead === 1 ? figure.ahead : null;
  // Three sentences at most: what both began with makes way first, then the last of the rest.
  const brief = () => (said.length > 3 && result.startedWith !== null ? said.slice(1) : said).slice(0, 3);
  const summed = () => {
    said.push(...leadSummary(result, nouns, state.kind === 'playing'));
    return brief();
  };
  if (!figure || winner === null) return summed();
  const compared = figure.turns.filter((turn, i) => turn > 0 && figure.led[i] !== null);
  const newest = compared.at(-1);
  const behind = lastTogether(result);
  /** The turn the two are compared at, where one of them stopped before the other. */
  const until = state.kind !== 'playing' && behind && behind.turn > 0 ? behind.turn : undefined;
  if (until !== undefined) said.push(`${names[behind!.side]} stopped at turn ${until}, so the two are compared ${newest === undefined || newest === until ? 'there' : `at turn ${newest}`}.`);
  // A run nobody judged says first how its two ended, and the sentence after it goes on about the same colony.
  const ended = state.kind === 'unjudged' || state.kind === 'stopped' || state.kind === 'again';
  if (ended) said.push(`${possessive(names[winner])} ${nouns.settlement} ${holds(figure, winner, nouns, false)}.`);
  const loser = otherSide(winner);
  const [won, lost] = [risksOf(result, winner, until), risksOf(result, loser, until)];
  const careful = won.plans > 0 && won.risks === 0 && lost.risks > 0;
  if (figure.ahead !== winner) return summed();
  /** A lead taken at the newest turn has not held yet. */
  const held = figure.since !== null && figure.since < (newest ?? 0);
  const since = result.turns.find(turn => turn.turn === figure.since);
  const cost = since?.sides[loser].plans.find(plan => plan.worked === false && effectOn(plan, figure.metric.id, false));
  const gain = since?.sides[winner].plans.find(plan => plan.worked === true && effectOn(plan, figure.metric.id, true));
  /** A figure where less is better goes up as it gets worse: a failure adds to it, and a success takes from it. */
  const less = figure.better === 'lower';
  if (since && cost) {
    const amount = amountWords(effectOn(cost, figure.metric.id, false)!.amount, figure, nouns);
    const whose = `${possessive(names[loser])} ${nouns.settlement}`;
    said.push(`At turn ${since.turn} ${kindOf(cost)} failed and ${less ? `added ${amount} to ${whose}` : `cost ${whose} ${amount}`}.`);
    if (careful || held) said.push(`${names[winner]} ${listed([careful ? 'took no risks' : '', held ? 'led from there' : ''].filter(Boolean))}.`);
    return brief();
  }
  if (since && since.turn !== result.turns[0]?.turn && gain) {
    const amount = amountWords(effectOn(gain, figure.metric.id, true)!.amount, figure, nouns);
    said.push(`At turn ${since.turn} ${kindOf(gain)} worked and ${less ? 'took off' : 'added'} ${amount}, and ${names[winner]} ${held ? 'led from there' : 'went ahead'}.`);
  } else if (figure.since !== null) {
    const noun = figureNoun(figure, nouns);
    said.push(figure.since <= (compared[0] ?? 1)
      ? `${ended ? 'It led' : `${names[winner]} led on ${noun}`} from the first turn${(compared[0] ?? 0) > (result.turns[0]?.turn ?? 1) ? ' both recorded' : ''}.`
      : `${ended ? 'It went ahead' : `${names[winner]} went ahead on ${noun}`} at turn ${figure.since}${held ? ' and stayed there' : ''}.`);
  }
  if (careful) said.push(`${names[loser]} took ${lost.risks === lost.plans && lost.risks > 1 ? 'a risk with every plan' : `${lost.risks} ${lost.risks === 1 ? 'risk' : 'risks'}`}, ${names[winner]} none.`);
  else if (won.plans > 0 && lost.plans > 0 && won.risks !== lost.risks) {
    const [a, b] = SIDES.map(side => risksOf(result, side, until).risks);
    said.push(`${names[0]} took ${a === 0 ? 'no risks' : `${a} ${a === 1 ? 'risk' : 'risks'}`}, ${names[1]} ${b === 0 ? 'none' : b}.`);
  }
  return brief();
}

function aloneReason(result: RunResult, nouns: ResultNouns): string[] {
  const { plans, risks, worked } = risksOf(result, 0);
  const said: string[] = [];
  if (result.startedWith !== null) said.push(`It began with ${counted(plainNumber(result.startedWith), nouns.people.toLowerCase())}.`);
  if (plans > 0) said.push(`${risks === 0 ? 'No plan was a risk' : risks === plans ? 'Every plan was a risk' : `${risks} of ${plans} plans ${risks === 1 ? 'was a risk' : 'were risks'}`}, and ${worked === plans ? 'all of them' : `${worked} of ${plans}`} worked.`);
  return said;
}

/** Who finished ahead on what, in one or two sentences: "Dietrich Voss finished ahead on food and modules, Aria Chen on power. Morale ended level." A run still playing says who is ahead. */
export function leadSummary(result: RunResult, nouns: ResultNouns = PLAIN_NOUNS, playing = false): string[] {
  const on = (side: Side) => result.figures.filter(figure => figure.ahead === side).map(figure => figureNoun(figure, nouns));
  const level = result.figures.filter(figure => figure.ahead === 'level').map(figure => figureNoun(figure, nouns));
  const [a, b] = [on(0), on(1)];
  const first: Side = b.length > a.length ? 1 : 0;
  const [more, fewer] = first === 0 ? [a, b] : [b, a];
  const said: string[] = [];
  if (more.length > 0) {
    said.push(`${result.names[first]} ${playing ? 'is' : 'finished'} ahead on ${listed(more)}${fewer.length > 0 ? `, ${result.names[otherSide(first)]} on ${listed(fewer)}` : ''}.`);
  }
  if (level.length > 0) {
    const text = listed(level);
    said.push(`${capital(text)} ${playing ? level.length > 1 || isMany(text) ? 'are' : 'is' : 'ended'} level.`);
  }
  return said;
}

/** What a turn says over its two columns. */
export interface TurnWords {
  turn: number;
  /** What happened, after "Turn 2: ". */
  finding: string;
  line: string;
}

/** Under this share of what a figure starts at, a plan's effect on it is too small to say. */
const SLIGHT = 0.02;

/**
 * What a failed plan did, at most two things, the largest first: "costs 7
 * months of food and 12 points of morale", or "adds 5 points of risk" for a
 * figure where less is better. The figures the result shows come before any
 * other measure, which is named only where the plan harmed none of them.
 * `whom` is who it costs: "the colony ".
 */
function harm(plan: ResultPlan | undefined, nouns: ResultNouns, whom = ''): string {
  const all = (plan?.effects ?? []).filter(effect => !effect.good && effect.weight >= SLIGHT);
  const shown = all.filter(effect => effect.shown);
  const told = (shown.length > 0 ? shown : all).slice(0, 2);
  const said = (effects: readonly PlanEffect[]) => listed(effects.map(effect => amountWords(effect.amount, effect, nouns)));
  const [took, added] = [told.filter(effect => effect.amount < 0), told.filter(effect => effect.amount > 0)];
  return listed([took.length > 0 ? `costs ${whom}${said(took)}` : '', added.length > 0 ? `adds ${said(added)}` : ''].filter(Boolean));
}

const plansWorked = (plans: readonly ResultPlan[]): boolean | null => {
  const told = plans.filter(plan => plan.worked !== null);
  return told.length === 0 ? null : told.every(plan => plan.worked);
};

/**
 * Each turn's finding, made by rule: the first of these that is true and that
 * no earlier turn has said. Both plans failed; one did; the lead on the
 * result's figure changed for good; one leader's reached twice the other's;
 * both lost people; the one behind gained its most and still fell back; one
 * crisis met both; the run ended. A turn with none of them says its crisis.
 * `ending` is what became of the run after its last turn: null while it plays.
 */
export function turnFindings(result: RunResult, figure: ResultFigure | null, nouns: ResultNouns = PLAIN_NOUNS, ending: 'ends' | 'stops' | null = 'ends'): TurnWords[] {
  const { names, turns } = result;
  const people = nouns.people.toLowerCase();
  const said = new Set<string>();
  const once = (key: string): boolean => (said.has(key) ? false : (said.add(key), true));
  const noun = figure ? figureNoun(figure, nouns) : '';
  const valueAt = (side: Side, turn: number) => (figure ? valuesAt(figure, turn)[side] : undefined);
  const whose = (side: Side) => `${possessive(names[side])} ${nouns.settlement}`;
  /** The story figure's two values as a pair, the leader's first, the unit said once: "27 months to 17". */
  const pair = (first: Side, turn: number) => valuePair([valueAt(first, turn), valueAt(otherSide(first), turn)], figure!.metric);

  return turns.map((one, i): TurnWords => {
    const before = turns[i - 1];
    const last = ending !== null && i === turns.length - 1;
    if (result.alone) return aloneTurn(result, one, before, figure, nouns);
    const worked = SIDES.map(side => plansWorked(one.sides[side].plans));
    const failed = SIDES.filter(side => worked[side] === false);
    const failing = (side: Side) => one.sides[side].plans.find(plan => plan.worked === false);
    const cost = (side: Side, whom = '') => harm(failing(side), nouns, whom);

    if (failed.length === 2 && once('both fail')) {
      const [a, b] = SIDES.map(side => cost(side));
      return { turn: one.turn, finding: 'both plans fail', line: a && b
        ? `${possessive(names[0])} ${a}. ${possessive(names[1])} ${b}.` : 'Neither plan did what it was for.' };
    }
    if (failed.length === 1 && once(`fails ${failed[0]}`)) {
      const [side] = failed;
      const took = cost(side, `the ${nouns.settlement} `);
      return { turn: one.turn, finding: `${possessive(names[side])} plan fails`,
        line: [took && `It ${took}.`, worked[otherSide(side)] && `${possessive(names[otherSide(side)])} works.`].filter(Boolean).join(' ') };
    }
    const change = figure && leadChange(figure);
    if (change?.turn === one.turn && once('ahead')) {
      return { turn: one.turn, finding: `${names[change.side]} goes ahead`, line: `${names[change.side]} leads on ${noun}, ${pair(change.side, one.turn)}${ending === null || last ? '' : ', and stays ahead to the end'}.` };
    }
    if (figure && figure.better === 'higher') {
      const [a, b] = [valueAt(0, one.turn), valueAt(1, one.turn)];
      const lead = leadOf(a, b, 'higher');
      if ((lead === 0 || lead === 1) && a !== undefined && b !== undefined && a > 0 && b > 0) {
        const ratio = lead === 0 ? a / b : b / a;
        if (ratio > 2 && !last && once('twice')) return { turn: one.turn, finding: `${names[lead]} has more than twice the ${noun}`, line: `${pair(lead, one.turn)}.` };
      }
    }
    const crowd = (side: Side) => [before?.sides[side].people, one.sides[side].people] as const;
    const shrank = SIDES.every(side => { const [was, is] = crowd(side); return was !== undefined && is !== undefined && is < was; });
    if (shrank && once('shrink')) {
      return { turn: one.turn, finding: `both lose ${people}`,
        line: `${whose(0)} goes from ${crowd(0)[0]} to ${crowd(0)[1]}, ${possessive(names[1])} from ${crowd(1)[0]} to ${crowd(1)[1]}.` };
    }
    if (figure && before && !last && (figure.ahead === 0 || figure.ahead === 1)) {
      const behind = otherSide(figure.ahead);
      const step = (side: Side, at: number) => {
        const [is, was] = [valueAt(side, turns[at].turn), at > 0 ? valueAt(side, turns[at - 1].turn) : undefined];
        return is === undefined || was === undefined ? undefined : is - was;
      };
      const gained = step(behind, i);
      const other = step(figure.ahead, i);
      const trails = leadOf(valueAt(0, one.turn), valueAt(1, one.turn), figure.better) === figure.ahead;
      const most = trails && gained !== undefined && gained > 0 && turns.slice(1, i).every((_, at) => (step(behind, at + 1) ?? 0) < gained);
      if (most && i > 1 && other !== undefined && other > gained && figure.better === 'higher' && once('still')) {
        return { turn: one.turn, finding: `${names[behind]} gains and still falls back`,
          line: `${names[behind]} adds ${amountWords(gained, figure, nouns)}, ${names[figure.ahead]} ${valueWords(other, figure.metric).endsWith('%') ? plainNumber(other) : valueWords(other, figure.metric)}.` };
      }
    }
    if (last) {
      const [a, b] = SIDES.map(side => one.sides[side].people);
      return { turn: one.turn, finding: `the run ${ending}`, line: a !== undefined && b !== undefined
        ? `${whose(0)} ${ending} with ${a} ${people}, ${possessive(names[1])} with ${b}.` : '' };
    }
    const [mine, theirs] = SIDES.map(side => one.sides[side].plans[0]?.crisis ?? '');
    const same = mine !== '' && mine === theirs;
    const both = mine !== '' && theirs !== '';
    const outcomes = worked.every(told => told === true) ? 'Both plans work.' : '';
    const lead = figure ? leadOf(valueAt(0, one.turn), valueAt(1, one.turn), figure.better) : null;
    const stands = figure && (lead === 0 || lead === 1) ? `${names[lead]} ends the turn ahead on ${noun}, ${pair(lead, one.turn)}.` : '';
    return {
      turn: one.turn,
      finding: same ? (once('one crisis') ? 'one crisis, two plans' : mine) : both && once('two crises') ? 'two crises, two plans' : mine || theirs || (last ? `the run ${ending}` : 'the run goes on'),
      line: [outcomes, stands].filter(Boolean).join(' '),
    };
  });
}

function aloneTurn(result: RunResult, one: ResultTurn, before: ResultTurn | undefined, figure: ResultFigure | null, nouns: ResultNouns): TurnWords {
  const [plan] = one.sides[0].plans;
  const took = harm(plan?.worked === false ? plan : undefined, nouns, `the ${nouns.settlement} `);
  const [was, is] = [before?.sides[0].people, one.sides[0].people];
  const moved = figure && before ? [valuesAt(figure, before.turn)[0], valuesAt(figure, one.turn)[0]] : [];
  const line = took ? `It ${took}.`
    : moved[0] !== undefined && moved[1] !== undefined && figure
      ? `${changeWords(figure, 0, one.turn)}.`
      : was !== undefined && is !== undefined && was !== is ? `The ${nouns.settlement} goes from ${was} ${nouns.people.toLowerCase()} to ${is}.` : '';
  return { turn: one.turn, finding: plan?.worked === false ? 'the plan fails' : plan?.crisis || `turn ${one.turn} of the run`, line };
}

/** A figure's change over a turn: "Food falls from 21 to 17 months", "Modules hold at 3". */
export function changeWords(figure: ResultFigure, side: Side, turn: number): string {
  const at = figure.turns.indexOf(turn);
  const [is, was] = [figure.values[side][at], at > 0 ? figure.values[side][at - 1] : undefined];
  if (is === undefined) return '';
  if (was === undefined) return `${figure.label} ${valueWords(is, figure.metric)}`;
  // "Modules hold at 3", "Food holds at 21 months".
  const many = isMany(figure.label);
  if (signed(is) === signed(was)) return `${figure.label} ${many ? 'hold' : 'holds'} at ${valueWords(is, figure.metric)}`;
  const unit = valueWords(was, figure.metric).endsWith('%') ? valueWords(was, figure.metric) : signed(was);
  const moved = is > was ? 'rise' : 'fall';
  return `${figure.label} ${many ? moved : `${moved}s`} from ${unit} to ${valueWords(is, figure.metric)}`;
}

/** A colony's people at the end: "37 alive, 16 died, 23 born", what is 0 left out. */
export function peopleWords(alive: number | undefined, born: number, died: number): string {
  return [alive === undefined ? '' : `${alive} alive`, died > 0 ? `${died} died` : '', born > 0 ? `${born} born` : ''].filter(Boolean).join(', ');
}
