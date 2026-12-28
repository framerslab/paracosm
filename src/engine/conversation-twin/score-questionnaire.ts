/**
 * Scoring a questionnaire about one session or all of them.
 *
 * @module paracosm/engine/conversation-twin/score-questionnaire
 */

import { keyedValue, readAnswers, refuseAnswers, valueFault, type ItemResponse } from './responses.js';
import { mean } from './statistics.js';
import type { Questionnaire, QuestionnaireId } from './types.js';

/** A multi-item score of a questionnaire. */
export interface ScaleScore {
  /** The mean of the scale's items, minus-keyed ones reversed. */
  mean: number;
  /** The published conversion to a figure out of 100, on the scales that have one. */
  percent?: number;
}

/** One item asked twice. */
export interface RepeatScore {
  /** Id of the item. */
  item: string;
  first: number;
  second: number;
  /** How far apart the two answers are, whichever is higher. */
  discrepancy: number;
}

/** What {@link scoreQuestionnaire} returns. */
export interface QuestionnaireResult {
  questionnaire: QuestionnaireId;
  /** Every rated item by id. A minus-keyed item is reversed, so a high score on `S9r` means little was misunderstood. */
  items: Record<string, number>;
  /** By scale id. */
  scales: Record<string, ScaleScore>;
  /** Later answer minus earlier one, by the change's id. A change with an answer missing is left out. */
  changes: Record<string, number>;
  /** Present when the repeated item was asked. */
  repeat?: RepeatScore;
  /** Answers in words by item id. */
  text: Record<string, string>;
}

/** The repeated item's two answers. `again` are the answers under the repeat rule's id. */
function repeatScore(
  q: Questionnaire, again: readonly ItemResponse[], first: ReadonlyMap<string, number | string>,
): RepeatScore | undefined {
  if (!q.repeat || again.length === 0) return undefined;
  const { id, from } = q.repeat;
  const [{ value, repeats }] = again;
  const item = q.items.find((candidate) => candidate.id === repeats);
  const faults: string[] = [];
  if (again.length > 1) faults.push(`${id} is answered twice`);
  if (!item || !from.includes(item.id)) {
    faults.push(`${id} must say which item it repeats: ${from.join(', ')}`);
  } else {
    const fault = valueFault(item.scale, value);
    if (fault) faults.push(`${id} ${fault}`);
  }
  refuseAnswers(q.id, faults);
  const before = Number(first.get(item!.id));
  const second = Number(value);
  return { item: item!.id, first: before, second, discrepancy: Math.abs(before - second) };
}

/**
 * Score a questionnaire: each rated item, the scale means, the changes from
 * before to after, the published conversions and how far a repeated item
 * moved.
 *
 * The questions asked before a session and the repeated one may be left out;
 * the scores that need them are left out with them. Every other item needs
 * an answer. The repeated item's answer goes under the rule's id with
 * `repeats` naming the item: `{ id: 'S17', value: 5, repeats: 'S4' }`.
 *
 * @throws Error when an item has no answer, two, or one off its scale, and
 * when an answer is to no item.
 */
export function scoreQuestionnaire(answers: readonly ItemResponse[], q: Questionnaire): QuestionnaireResult {
  const isRepeat = (answer: ItemResponse) => q.repeat !== undefined && answer.id === q.repeat.id;
  const all = [...q.before, ...q.items];
  const read = readAnswers(
    q.id, all, answers.filter((answer) => !isRepeat(answer)), new Set(q.before.map((item) => item.id)),
  );

  const items: Record<string, number> = {};
  const text: Record<string, string> = {};
  for (const { id, scale, keyed } of all) {
    const value = read.get(id);
    if (typeof value === 'string') text[id] = value;
    else if (value !== undefined && scale.kind === 'rating' && keyed !== 'none') items[id] = keyedValue(value, keyed, scale);
  }

  const scales: Record<string, ScaleScore> = {};
  for (const scale of q.scales) {
    const score = mean(scale.items.map(({ id, keyed }) => keyedValue(Number(read.get(id)), keyed, scale)));
    scales[scale.id] = { mean: score, ...(scale.percent ? { percent: (score / scale.percent.divisor) * 100 } : {}) };
  }

  const changes: Record<string, number> = {};
  for (const { id, before, after } of q.changes) {
    const [earlier, later] = [read.get(before), read.get(after)];
    if (typeof earlier === 'number' && typeof later === 'number') changes[id] = later - earlier;
  }

  const repeat = repeatScore(q, answers.filter(isRepeat), read);
  return { questionnaire: q.id, items, scales, changes, ...(repeat ? { repeat } : {}), text };
}
