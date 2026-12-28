/**
 * The system text of a twin's calls: who the person is, how it writes and,
 * as a call needs them, what it remembers, what today is and how it talks.
 *
 * Everything of the caller's is put on one line and cut to a limit, as in
 * the persona block, so no value can start a line of its own or pass for a
 * rule.
 *
 * @module paracosm/runtime/conversation-twin/person-prompt
 */

import {
  CONVERSATION_DROP_ORDER, buildCueLine, buildPersonaBlock, hexacoChatUserModel,
  type ConversationPlanSession, type ConversationTwin,
} from '../../engine/conversation-twin/index.js';
import { clip, jsonLine } from '../../engine/persona-block/caller-text.js';
import type { TwinMemoryState } from './memory.js';
import { PROMPT_TEMPLATES, fill } from './prompt-templates.js';
import type { Turn } from './types.js';

/** The most characters of the twin's card, when the caller sets no other cap. */
export const DEFAULT_BLOCK_CAP = 4000;

/** Diary entries that go into a prompt whole, counted from the last. Older ones go in as one line each. */
const WHOLE_ENTRIES = 4;

/** Limits of single values, in characters. */
const LIMIT = { name: 80, sentence: 400, fact: 300, olderEntry: 160 } as const;

/** What the prompts call the agent. */
export interface AgentWords {
  /** In a sentence: its name, or "the chatbot". */
  mention: string;
  /** Where the twin is told whom it writes to. */
  introduced: string;
}

/** The words for an agent of this name, or of none. */
export function agentWords(name: string | undefined): AgentWords {
  const { agent } = PROMPT_TEMPLATES;
  const own = clip(name ?? '', LIMIT.name);
  return own === ''
    ? { mention: agent.unnamed, introduced: agent.introduced }
    : { mention: own, introduced: fill(agent.introducedByName, { agent: own }) };
}

/** A person as every call describes it. */
export interface PersonText {
  /** For the conversation and the questions about it. */
  full: string;
  /** For a trait inventory: without the line of trait names and percentiles, so the answers rest on the person and not on a label. */
  unlabelled: string;
  /** What of the subject the card in `full` does not hold, by name. */
  skipped: string[];
}

/** The lines on how a twin writes. */
function styleLines({ style }: ConversationTwin): string {
  const words = PROMPT_TEMPLATES.style;
  const [min, max] = style.words;
  return [
    words.heading,
    fill(words.length[style.length], { min, max }),
    words.register[style.register],
    words.directness[style.directness],
    style.emoji ? words.emoji.yes : words.emoji.no,
    words.typos[style.typos],
  ].join('\n');
}

/**
 * Write who a twin is.
 *
 * @param twin The record as its schema returned it, with the subject as the
 * caller gave it: the schema drops a field it does not know, and `skipped`
 * is to name it.
 * @throws RangeError when the cap is too small for the lines a card always has.
 */
export function describePerson(twin: ConversationTwin, agent: AgentWords, blockCap: number): PersonText {
  const { card, person, tendencies, longTerm, values } = PROMPT_TEMPLATES;
  const cardOf = (dropOrder: typeof CONVERSATION_DROP_ORDER) => buildPersonaBlock(twin.subject, {
    dropOrder, fence: card.fence, note: card.note, personalityWords: card.personality, cap: blockCap,
  });
  const cues = buildCueLine(
    { modelId: hexacoChatUserModel.id, traits: twin.subject.personality ?? {} }, hexacoChatUserModel, { preface: tendencies },
  );
  const around = (block: string) => [
    fill(person, { name: clip(twin.subject.name, LIMIT.name), introduced: agent.introduced }),
    block,
    cues,
    [
      fill(longTerm, { goal: clip(twin.goals.longTerm, LIMIT.sentence) }),
      fill(values, { values: twin.values.map((value) => clip(value, LIMIT.sentence)).join('; ') }),
    ].join('\n'),
    styleLines(twin),
  ].filter((part) => part !== '').join('\n\n');

  const { block, skipped, leftOut } = cardOf(CONVERSATION_DROP_ORDER);
  return {
    full: around(block),
    unlabelled: around(cardOf(CONVERSATION_DROP_ORDER.filter((field) => field !== 'personality')).block),
    skipped: [
      ...skipped,
      // The block's builder takes this one for known and prints no line of it.
      ...(twin.subject.scenarioExtensions === undefined ? [] : ['subject.scenarioExtensions']),
      ...leftOut.map((field) => `subject.${field}`),
    ],
  };
}

/** Whether the twin remembers anything of an earlier conversation. */
function remembers(memory: TwinMemoryState): boolean {
  return memory.digest !== '' || memory.diary.length > 0;
}

/** The first sentence of an entry, for the days that go in as one line. */
function inShort(entry: string): string {
  return clip(/^.*?[.!?](?=\s|$)/.exec(entry)?.[0] ?? entry, LIMIT.olderEntry);
}

/** The facts due, the digest and the diary. A part with nothing in it is left out. */
export function memoryText(twin: ConversationTwin, memory: TwinMemoryState, agent: AgentWords): string {
  const { facts, memory: words } = PROMPT_TEMPLATES;
  const due = new Set(memory.plantsDue);
  const older = memory.diary.slice(0, -WHOLE_ENTRIES);
  const recent = memory.diary.slice(-WHOLE_ENTRIES);
  const part = (heading: string, lines: string[]) => (lines.length === 0 ? '' : [heading, ...lines].join('\n'));
  return [
    part(
      fill(remembers(memory) ? facts.later : facts.first, { agent: agent.mention }),
      twin.plants.filter(({ id }) => due.has(id)).map(({ fact }) => fill(facts.line, { fact: clip(fact, LIMIT.fact) })),
    ),
    part(words.digest, memory.digest === '' ? [] : memory.digest.split('\n').map((line) => fill(words.digestLine, { line }))),
    part(words.older, older.map(({ date, entry }) => fill(words.entry, { date: dayOf(date), entry: inShort(entry) }))),
    part(words.recent, recent.map(({ date, entry }) => fill(words.entry, { date: dayOf(date), entry }))),
  ].filter((text) => text !== '').join('\n\n');
}

/** The calendar date of an ISO date or date and time. */
function dayOf(date: string): string {
  return date.slice(0, 10);
}

/** The day: its date, how long since the last conversation when there was one, the mood and the goal. */
export function todayText(day: ConversationPlanSession, memory: TwinMemoryState, agent: AgentWords): string {
  const { today } = PROMPT_TEMPLATES;
  const { today: sameDay, yesterday, before } = today.lastTalked;
  const since = day.daysSince === 0 ? sameDay : day.daysSince === 1 ? yesterday : before;
  return [
    fill(today.date, { date: dayOf(day.date) }),
    ...(remembers(memory) ? [fill(since, { agent: agent.mention, days: day.daysSince })] : []),
    fill(today.mood, { mood: clip(day.mood, LIMIT.sentence) }),
    fill(today.goal, { goal: clip(day.goal, LIMIT.sentence) }),
  ].join('\n');
}

/** How the twin talks. The line on earlier facts goes in once there is an earlier conversation. */
export function rulesText(memory: TwinMemoryState, agent: AgentWords): string {
  const { rules } = PROMPT_TEMPLATES;
  return [rules.heading, ...rules.lines, ...(remembers(memory) ? [rules.earlierFacts] : [])]
    .map((line) => fill(line, { agent: agent.mention }))
    .join('\n');
}

/**
 * A session's messages, one line each. A message is quoted as JSON writes it,
 * so a line break in a reply shows and cannot start a line that looks like
 * another speaker's.
 */
export function transcriptText(transcript: readonly Turn[], agent: AgentWords): string {
  const { transcript: words } = PROMPT_TEMPLATES;
  const speaker = agent.mention.charAt(0).toUpperCase() + agent.mention.slice(1);
  return transcript.map((turn) => fill(
    turn.speaker === 'twin' ? words.twin : words.agent, { agent: speaker, text: jsonLine(turn.text) },
  )).join('\n');
}
