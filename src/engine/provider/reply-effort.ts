/**
 * The reasoning effort Paracosm's calls send.
 *
 * GPT-6 models think before they answer, and the tokens they think with count
 * against the call's `maxTokens`. With no effort named they run at their
 * default, which on GPT-6 Luna and GPT-6.1 Terra is several times the
 * thinking of `low`. Paracosm's calls ask for one structured answer from
 * facts already in the prompt, under a limit sized for that answer, so they
 * name `low`.
 *
 * @module paracosm/engine/provider/reply-effort
 */
import type { LlmProvider } from '../types.js';

/**
 * The `effort` option of a call to `model`, to spread into it: `low` on a
 * GPT-6 model at OpenAI, nothing for any other model, which then runs as its
 * provider sets it.
 */
export function replyEffort(provider: LlmProvider | undefined, model: string | undefined): { effort?: 'low' } {
  return provider === 'openai' && model !== undefined && /^gpt-6(?![0-9])/i.test(model) ? { effort: 'low' } : {};
}
