/**
 * What a record says about the code and data behind it: the package's
 * version and a hash of each input.
 *
 * @module paracosm/runtime/conversation-twin/provenance
 */

import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import {
  hexacoChatUserModel, instruments, type ConversationPlan, type ConversationTwin,
} from '../../engine/conversation-twin/index.js';
import { canonicalJson } from '../io/canonical-json.js';
import { PROMPT_TEMPLATES } from './prompt-templates.js';

/** SHA-256 of a value as JSON with its keys sorted, so the order fields were written in does not matter. */
export function hashOf(value: unknown): string {
  return `sha256:${createHash('sha256').update(canonicalJson(value)).digest('hex')}`;
}

/** Hashes of everything a conversation was made from. */
export interface ConversationHashes {
  /** The trait model the twin's cues come from. */
  traitModel: string;
  /** Each item bank and questionnaire, by its id. */
  itemBanks: Record<string, string>;
  promptTemplates: string;
  /** The twin's record, as checked. */
  twin: string;
  /** The plan, with its defaults filled in. */
  plan: string;
}

/** The hashes of one conversation's inputs. */
export function conversationHashes(twin: ConversationTwin, plan: ConversationPlan): ConversationHashes {
  return {
    traitModel: hashOf(hexacoChatUserModel),
    itemBanks: Object.fromEntries(Object.values(instruments).map((bank) => [bank.id, hashOf(bank)])),
    promptTemplates: hashOf(PROMPT_TEMPLATES),
    twin: hashOf(twin),
    plan: hashOf(plan),
  };
}

/**
 * The version of this package, or `unknown` in a bundle that left its
 * package.json behind. `src/` and `dist/` hold this module at the same depth.
 */
export function packageVersion(): string {
  try {
    const { name, version } = createRequire(import.meta.url)('../../../package.json') as { name?: unknown; version?: unknown };
    return name === 'paracosm' && typeof version === 'string' ? version : 'unknown';
  } catch {
    return 'unknown';
  }
}
