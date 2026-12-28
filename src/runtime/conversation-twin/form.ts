/**
 * Items as the twin reads them, and its answers read back. The lines are
 * numbered and no item id is shown, since an id can hint at what an item
 * measures.
 *
 * @module paracosm/runtime/conversation-twin/form
 */

import { z } from 'zod';
import { AGENT_NAME_SLOT, type ItemResponse, type ItemScale } from '../../engine/conversation-twin/index.js';
import type { AskedItem } from './item-order.js';
import { PROMPT_TEMPLATES, fill } from './prompt-templates.js';

/** A set of items put into one request. */
export interface ItemForm {
  /** The numbered lines and the form of the answer. */
  text: string;
  /** The answers by line number. */
  answers: z.ZodType<Record<string, number | string>>;
  /** The answers under their item ids, in the order asked. */
  read(answers: Record<string, number | string>): ItemResponse[];
}

/** What a scale asks for, in words. */
function scaleWords(scale: ItemScale): string {
  const { form } = PROMPT_TEMPLATES;
  if (scale.kind === 'text') {
    const { maxSentences } = scale;
    return fill(form.words, { sentences: `${maxSentences} ${maxSentences === 1 ? 'sentence' : 'sentences'}` });
  }
  const anchors = Object.entries(scale.anchors).map(([point, words]) => fill(form.anchor, { point, words }));
  return fill(form.rating, { min: scale.min, max: scale.max, anchors: anchors.join(', ') });
}

/** Every whole number of a scale is listed, so an answer off it or between two points is refused. */
function answerSchema(scale: ItemScale): z.ZodType<number | string> {
  if (scale.kind === 'text') return z.string().refine((text) => text.trim() !== '', 'is empty');
  return z.literal(Array.from({ length: scale.max - scale.min + 1 }, (_, i) => scale.min + i));
}

/** An item's text with the agent's name in its place, with a capital where the name starts the text. */
function itemText(text: string, agent: string): string {
  const named = text.split(AGENT_NAME_SLOT).join(agent);
  return named.charAt(0).toUpperCase() + named.slice(1);
}

/** The form for a list of items, about an agent called `agent`. */
export function itemForm(asked: readonly AskedItem[], agent: string): ItemForm {
  const { form } = PROMPT_TEMPLATES;
  const lines = asked.map(({ item }, i) =>
    fill(form.line, { number: i + 1, text: itemText(item.text, agent), scale: scaleWords(item.scale) }));
  return {
    text: [...lines, '', form.answer].join('\n'),
    answers: z.object(Object.fromEntries(asked.map(({ item }, i) => [String(i + 1), answerSchema(item.scale)]))),
    read: (answers) => asked.map(({ id, repeats }, i): ItemResponse => {
      const value = answers[String(i + 1)];
      return {
        id,
        value: typeof value === 'string' ? value.trim() : value,
        ...(repeats === undefined ? {} : { repeats }),
      };
    }),
  };
}
