/**
 * One request to the twin's model, read and checked. An answer that cannot
 * be used is asked for once more; the second time it is an error. Nothing
 * else is retried: what the caller's `generate` throws passes through.
 *
 * @module paracosm/runtime/conversation-twin/ask
 */

import { z } from 'zod';
import { TwinReplyInvalidError } from './errors.js';
import { PROMPT_TEMPLATES, fill } from './prompt-templates.js';
import type { TwinCallPurpose, TwinGenerate, TwinRequest } from './types.js';

/** One answered call of the twin's model. */
export interface TwinCall {
  purpose: TwinCallPurpose;
  /** The planned session it was made in; absent on a call for an inventory. */
  session?: number;
  /** The slot, on a `turn` call. */
  slot?: number;
  /** Id of the model that answered. */
  model: string;
  /** Whether this was the second request, after an answer that could not be used. */
  reask: boolean;
  /** As the caller's `generate` gave it. */
  usage?: { input: number; output: number };
}

/** An answer as read, or what is wrong with it. */
export type ReadReply<T> = { ok: true; value: T } | { ok: false; fault: string };

/** Where a call is made from and who hears of it. */
export interface CallLine {
  generate: TwinGenerate;
  onCall?: (call: TwinCall) => void;
}

/** How many faults a second request names. */
const FAULTS_SHOWN = 5;

/** The JSON object in a text: whole, inside a code fence, or with words around it. */
function objectIn(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end < start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

/** Reads an answer that must be a JSON object of one shape. */
export function jsonReply<T>(schema: z.ZodType<T>): (text: string) => ReadReply<T> {
  return (text) => {
    const found = objectIn(text);
    if (found === undefined) return { ok: false, fault: 'it is not one JSON object' };
    const checked = schema.safeParse(found);
    if (checked.success) return { ok: true, value: checked.data };
    const faults = checked.error.issues.slice(0, FAULTS_SHOWN).map(({ path, message }) => `${path.join('.')}: ${message}`);
    return { ok: false, fault: faults.join('; ') };
  };
}

/** Reads an answer in plain text, which must hold some. */
export function textReply(text: string): ReadReply<string> {
  const trimmed = text.trim();
  return trimmed === '' ? { ok: false, fault: 'it is empty' } : { ok: true, value: trimmed };
}

/**
 * Make one request and read its answer.
 *
 * @throws TwinReplyInvalidError when the second answer cannot be used either.
 */
export async function ask<T>(
  line: CallLine, request: TwinRequest, read: (text: string) => ReadReply<T>, at: Pick<TwinCall, 'session' | 'slot'>,
): Promise<T> {
  const { purpose } = request;
  const send = async (user: string, reask: boolean): Promise<{ text: string; answer: ReadReply<T> }> => {
    const { text, model, usage } = await line.generate({ ...request, user });
    line.onCall?.({ purpose, ...at, model, reask, ...(usage ? { usage } : {}) });
    return { text, answer: read(text) };
  };
  const first = await send(request.user, false);
  if (first.answer.ok) return first.answer.value;
  const second = await send(`${request.user}\n\n${fill(PROMPT_TEMPLATES.askAgain, { fault: first.answer.fault })}`, true);
  if (second.answer.ok) return second.answer.value;
  throw new TwinReplyInvalidError({ purpose, raw: second.text, reason: second.answer.fault });
}
