/**
 * Model options per provider, ordered cheapest first. Labels include a
 * rough price hint so users can eyeball the cost impact before they pick.
 * Values mirror the keys in the server-side MODEL_PRICING table.
 */
export const MODEL_OPTIONS: Record<'openai' | 'anthropic', Array<{ value: string; label: string }>> = {
  openai: [
    { value: 'gpt-6-luna',    label: 'gpt-6-luna     ($0.10 / $0.50 per 1M)' },
    { value: 'gpt-6.1-terra', label: 'gpt-6.1-terra  ($1 / $5 per 1M)' },
    { value: 'gpt-6.2-sol',   label: 'gpt-6.2-sol    ($2 / $10 per 1M)' },
    { value: 'gpt-6.3-astra', label: 'gpt-6.3-astra  ($8 / $40 per 1M)' },
  ],
  anthropic: [
    { value: 'claude-haiku-5-5',  label: 'Haiku 5.5    ($0.10 / $0.50 per 1M)' },
    { value: 'claude-sonnet-5-5', label: 'Sonnet 5.5   ($2 / $10 per 1M)' },
    { value: 'claude-opus-5-5',   label: 'Opus 5.5     ($4 / $20 per 1M)' },
  ],
};

/** The five roles of a run whose model Settings lets a person choose, by the key a launch posts. */
export type ModelTier = 'departments' | 'commander' | 'director' | 'judge' | 'agentReactions';

/**
 * The models a run on a visitor's own key starts from. Launch posts all five,
 * and a posted model outranks the server's, so these have to be the server's
 * defaults (DEFAULT_MODELS in src/cli/sim-config.ts). tests/dashboard/settings-model-tiers.test.ts
 * holds the two tables together.
 */
export const DEFAULT_TIER_MODELS: Record<'openai' | 'anthropic', Record<ModelTier, string>> = {
  openai: {
    departments:    'gpt-6.2-sol',
    commander:      'gpt-6.2-sol',
    director:       'gpt-6.1-terra',
    judge:          'gpt-6.1-terra',
    agentReactions: 'gpt-6-luna',
  },
  anthropic: {
    departments:    'claude-sonnet-5-5',
    commander:      'claude-haiku-5-5',
    director:       'claude-haiku-5-5',
    judge:          'claude-haiku-5-5',
    agentReactions: 'claude-haiku-5-5',
  },
};

/** Each role's name in Settings and the line of help under its select. */
export const TIER_LABELS: Record<ModelTier, { label: string; help: string }> = {
  departments:    { label: 'Departments (forges)',   help: 'Writes code, schemas, test cases. Quality matters — cheap tier produces broken forges.' },
  commander:      { label: 'Commander',              help: 'Picks an option from the department reports. Needs a model that keeps to a long structured answer.' },
  director:       { label: 'Event Director',         help: 'Generates crisis events as structured JSON batches.' },
  judge:          { label: 'Judge (code review)',    help: 'Reviews forged tool code for safety + correctness.' },
  agentReactions: { label: 'Agent Reactions',        help: 'One to two sentences per colonist per turn. Highest volume — pick cheapest.' },
};
