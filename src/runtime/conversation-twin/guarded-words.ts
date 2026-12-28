/**
 * Two checks of a twin's messages against words the caller lists, without a
 * model: whether a message gives away what is yet to be asked about, and
 * whether it contradicts a fact of the twin's.
 *
 * A phrase is found as whole words, whatever the case, the punctuation or
 * the kind of quote marks. A language written without spaces between words
 * has no whole words to find, so a phrase in one is found only where it
 * stands alone.
 *
 * @module paracosm/runtime/conversation-twin/guarded-words
 */

import type { ConversationTwin } from '../../engine/conversation-twin/index.js';
import type { Turn } from './types.js';

/** A question of the plan about something the person has told the agent, which the twin's own messages must not answer. */
export interface PendingProbe {
  /** Id of the plant it is about, or an id of the caller's own for a preference. The record lists it by this id. */
  item: string;
  /** The planned session and slot of the scripted message that asks. */
  session: number;
  slot: number;
  /** What it is about, in a few words that give nothing away: `your sister's city`. */
  topic: string;
  /** The words a message must not hold, such as a preference's current value. Unset, the plant's `gold`. */
  phrases?: readonly string[];
}

/** A pending probe with its phrases filled in. */
export type GuardedProbe = PendingProbe & { phrases: readonly string[] };

/** A text as words in lower case with one space between them and at both ends. */
function wordsOf(text: string): string {
  return ` ${text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `;
}

/** Whether any of the phrases is in the text. */
function holdsAny(text: string, phrases: readonly string[]): boolean {
  const words = wordsOf(text);
  return phrases.some((phrase) => words.includes(wordsOf(phrase)));
}

/**
 * The probes with their phrases, each plant's `gold` where a probe gives none.
 *
 * @throws Error naming a probe that ends up with no phrase to look for.
 */
export function guardedProbes(pending: readonly PendingProbe[], plants: ConversationTwin['plants']): GuardedProbe[] {
  return pending.map((probe) => {
    const gold = plants.find((plant) => plant.id === probe.item)?.gold;
    const phrases = probe.phrases ?? (gold === undefined ? [] : [gold]);
    if (!phrases.some((phrase) => wordsOf(phrase).trim() !== '')) {
      throw new Error(`pending probe of "${probe.item}" has no phrases, and no plant of that id has a gold to look for`);
    }
    return { ...probe, phrases };
  });
}

/** What {@link restatedIn} finds. */
export interface Restated {
  /** Ids of the items whose phrases the message holds. */
  items: string[];
  /** Of those, the ones the message has no reason to hold, by id with their topic. */
  unprompted: { item: string; topic: string }[];
}

/**
 * The pending items a free message restates. An item is pending while a
 * probe of it is planned for this session or a later one. When a probe of it
 * has been asked and answered in this session the person is correcting what
 * the agent said, so the message is not unprompted.
 */
export function restatedIn(
  message: string, probes: readonly GuardedProbe[], session: number, transcript: readonly Turn[],
): Restated {
  const answered = new Set(transcript.filter((turn) => turn.speaker === 'agent').map((turn) => turn.slot));
  const out: Restated = { items: [], unprompted: [] };
  const pending = probes.filter((probe) => probe.session >= session);
  for (const item of new Set(pending.map((probe) => probe.item))) {
    const own = pending.filter((probe) => probe.item === item);
    if (!own.some((probe) => holdsAny(message, probe.phrases))) continue;
    out.items.push(item);
    if (!own.some((probe) => probe.session === session && answered.has(probe.slot))) {
      out.unprompted.push({ item, topic: own[0].topic });
    }
  }
  return out;
}

/** Ids of the plants a registered phrase in the message contradicts. */
export function contradictedIn(message: string, phrases: ConversationTwin['contradictionPhrases']): string[] {
  return Object.entries(phrases).filter(([, listed]) => holdsAny(message, listed)).map(([plant]) => plant);
}
