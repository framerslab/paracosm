/**
 * The models a run's roles take when the run names none, for the providers
 * Paracosm has tuned role by role. A module with nothing but types to import,
 * so the server and the dashboard's Settings read one table: the page shows
 * the models a run gets, and its bundle takes in none of the server's code.
 *
 * @module paracosm/runtime/economics/default-models
 */
import type { LlmProvider, SimulationModelConfig } from '../../engine/types.js';

/**
 * Default model assignments per provider.
 *
 * Tier strategy (OpenAI's models and prices read 2026-12-23):
 *
 * - `departments` stays on the strong tier because departments forge tools.
 *   Writing correct code, schemas, and test cases needs real reasoning, and
 *   a broken forge wastes judge calls.
 *
 * - `commander` is on the strong tier on OpenAI: it picks the option the
 *   whole turn follows, one call an event, and has the longest answer
 *   format (10 fields, nested arrays).
 *
 * - `director` is mid-tier. It emits structured batch JSON from world state
 *   plus a research packet, on a well-cached system prompt.
 *
 * - `judge` is mid-tier. A judge that approves bad code is a net loss,
 *   because approved tools run against real state.
 *
 * - `agentReactions` is on the cheapest class: about 100 people x 6 turns of
 *   one-to-two-sentence calls.
 *
 * Measured 2026-12-23 on Mars Genesis, seed 950, 3 turns, 5 departments, 100
 * people, one leader a run: 0.27 and 0.32 USD, every forge approved, no
 * answer that failed its format (0.64 and 0.64 on the GPT-5.4 set before).
 * Sol forges fewer tools than gpt-5.4 did (2 or 3 a run, 7 before) and uses
 * one in every report. gpt-6-luna in the departments forges 3 or 4 for
 * about 0.10 USD a run, and uses one in 15 of 19 reports.
 */
export const DEFAULT_MODELS: Readonly<Partial<Record<LlmProvider, SimulationModelConfig>>> = {
  openai: {
    // Strong tier: forge code correctness.
    departments: 'gpt-6.2-sol',
    commander: 'gpt-6.2-sol',
    director: 'gpt-6.1-terra',
    judge: 'gpt-6.1-terra',
    // Cheapest: high-volume parallel reactions.
    agentReactions: 'gpt-6-luna',
  },
  anthropic: {
    // Flagship: forge code correctness.
    departments: 'claude-sonnet-5-5',
    // Mid-tier: structured output, no novel code.
    commander: 'claude-haiku-5-5',
    director: 'claude-haiku-5-5',
    judge: 'claude-haiku-5-5',
    // Cheapest: high-volume parallel reactions.
    agentReactions: 'claude-haiku-5-5',
  },
};
