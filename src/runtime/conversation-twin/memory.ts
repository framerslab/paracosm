/**
 * What a twin carries from session to session, as plain data the caller can
 * save: the digest of what came before the plan, the diary, the facts told
 * so far, and where an open session stands.
 *
 * @module paracosm/runtime/conversation-twin/memory
 */

import { z } from 'zod';
import type { ConversationPlan, ConversationPlant, ConversationTwin } from '../../engine/conversation-twin/index.js';
import { clip, flatten } from '../../engine/persona-block/caller-text.js';
import { TwinStateMismatchError } from './errors.js';

/** The version of {@link TwinMemoryState} this release writes and reads. */
export const TWIN_STATE_VERSION = 1;

/** One day's entry in the twin's diary. */
const DiaryEntrySchema = z.strictObject({
  session: z.number().int(),
  date: z.string(),
  /** On one line, at most the plan's `diaryWords`. */
  entry: z.string(),
  /** Whether the twin wrote more than that and the entry ends where the limit fell. */
  cut: z.boolean(),
});

/** An entry of a twin's diary. */
export type DiaryEntry = z.infer<typeof DiaryEntrySchema>;

/** The schema of a saved state. */
const TwinMemoryStateSchema = z.strictObject({
  version: z.literal(TWIN_STATE_VERSION),
  twinId: z.string(),
  /** What came before the plan, within the plan's `digestTokens`. Empty when the plan gives none. */
  digest: z.string(),
  /** One entry for each session closed, in order. */
  diary: z.array(DiaryEntrySchema),
  /** Ids of the plants told by now, or to be told in the open session. */
  plantsDue: z.array(z.string()),
  /** Frustrated turns of the open session; 0 between sessions. */
  strikes: z.number().int().min(0),
  /** The session that has started and is not closed; null between sessions. */
  open: z.strictObject({
    session: z.number().int(),
    /** How the person felt before it, 1 to 9. */
    valenceBefore: z.number().int().min(1).max(9),
    /** The last slot the twin has taken; 0 before the first. */
    slot: z.number().int().min(0),
    /** Why the twin has left; null while it stays. */
    left: z.enum(['patience', 'goal']).nullable(),
  }).nullable(),
});

/** A twin's memory, as `state()` returns it and `restore` takes it. It is plain JSON. */
export type TwinMemoryState = z.infer<typeof TwinMemoryStateSchema>;

/**
 * Characters counted for one token. A tokenizer is a model's own and the
 * runner knows no model, so the digest is held to an estimate, the rule of
 * thumb for English text: https://help.openai.com/en/articles/4936856
 */
const CHARS_PER_TOKEN = 4;

/** What a cut text ends with, as `clip` writes it. */
const CUT = ' (cut)';

/** A digest held to a number of tokens: its lines in order, the last one that has no room cut and marked. */
export function cappedDigest(digest: string, tokens: number): string {
  const lines = digest.split(/[\r\n\u2028\u2029]+/).map(flatten).filter((line) => line !== '');
  const max = tokens * CHARS_PER_TOKEN;
  const whole = lines.join('\n');
  if (whole.length <= max) return whole;
  const kept: string[] = [];
  let room = max - CUT.length;
  for (const line of lines) {
    if (line.length > room) {
      kept.push(clip(line, Math.max(0, room)).trim());
      break;
    }
    kept.push(line);
    room -= line.length + 1;
  }
  return kept.join('\n');
}

/** An entry on one line, held to a number of words. */
export function cappedEntry(text: string, words: number): Pick<DiaryEntry, 'entry' | 'cut'> {
  const all = flatten(text).split(/\s+/);
  return { entry: all.slice(0, words).join(' '), cut: all.length > words };
}

/** The session a plant is told in, when its `where` names one. */
function toldIn({ where }: ConversationPlant): number | undefined {
  const number = /\bsession\s+(\d+)\b/i.exec(where)?.[1];
  return number === undefined ? undefined : Number(number);
}

/** The facts a twin has at the start of a plan: those whose `where` names no session. */
export function firstMemory(twin: ConversationTwin, plan: ConversationPlan): TwinMemoryState {
  return {
    version: TWIN_STATE_VERSION,
    twinId: twin.id,
    digest: cappedDigest(plan.backstoryDigest ?? '', plan.digestTokens),
    diary: [],
    plantsDue: twin.plants.filter((plant) => toldIn(plant) === undefined).map((plant) => plant.id),
    strikes: 0,
    open: null,
  };
}

/** The plants due once a session starts: those due before it, and those told in it or in a session before. */
export function plantsDueIn(session: number, memory: TwinMemoryState, plants: readonly ConversationPlant[]): string[] {
  const due = new Set(memory.plantsDue);
  return plants.filter((plant) => due.has(plant.id) || (toldIn(plant) ?? Infinity) <= session).map((plant) => plant.id);
}

/**
 * A saved state, checked and copied.
 *
 * @throws TwinStateMismatchError when it is another twin's, was written by a
 * newer release, or is no state.
 */
export function restoredMemory(saved: unknown, twinId: string): TwinMemoryState {
  const version = (saved as { version?: unknown } | null | undefined)?.version;
  if (typeof version === 'number' && version > TWIN_STATE_VERSION) {
    throw new TwinStateMismatchError(
      'version', `the saved state has version ${version}, and this release reads up to ${TWIN_STATE_VERSION}`,
    );
  }
  const read = TwinMemoryStateSchema.safeParse(saved);
  if (!read.success) {
    const { path, message } = read.error.issues[0];
    throw new TwinStateMismatchError('shape', `this is no saved state of a twin: ${path.join('.') || 'the value'}: ${message}`);
  }
  if (read.data.twinId !== twinId) {
    throw new TwinStateMismatchError('twin', `the saved state is of twin "${read.data.twinId}", not "${twinId}"`);
  }
  return read.data;
}
