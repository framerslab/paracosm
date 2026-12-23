/**
 * Model options per provider, ordered cheapest first. Labels include a
 * rough price hint so users can eyeball the cost impact before they pick.
 * Values mirror the keys in the server-side MODEL_PRICING table.
 */
export const MODEL_OPTIONS: Record<'openai' | 'anthropic', Array<{ value: string; label: string }>> = {
  openai: [
    { value: 'gpt-5.4-nano',  label: 'gpt-5.4-nano  ($0.20 / $1.25 per 1M)' },
    { value: 'gpt-5.4-mini',  label: 'gpt-5.4-mini  ($0.75 / $4.50 per 1M)' },
    { value: 'gpt-4o',        label: 'gpt-4o        ($2.50 / $10.00 per 1M)' },
    { value: 'gpt-5.4',       label: 'gpt-5.4       ($2.50 / $15.00 per 1M)' },
    { value: 'gpt-5.4-pro',   label: 'gpt-5.4-pro   ($30 / $180 per 1M — avoid)' },
  ],
  anthropic: [
    { value: 'claude-haiku-5-5',  label: 'Haiku 5.5    ($0.10 / $0.50 per 1M)' },
    { value: 'claude-sonnet-5-5', label: 'Sonnet 5.5   ($2 / $10 per 1M)' },
    { value: 'claude-opus-5-5',   label: 'Opus 5.5     ($4 / $20 per 1M)' },
  ],
};

export type ModelTier = 'departments' | 'commander' | 'director' | 'judge' | 'agentReactions';

/**
 * The models a run on a visitor's own key starts from. Launch posts all five,
 * and a posted model outranks the server's, so these have to be the server's
 * defaults (DEFAULT_MODELS in src/cli/sim-config.ts). tests/dashboard/settings-model-tiers.test.ts
 * holds the two tables together.
 */
export const DEFAULT_TIER_MODELS: Record<'openai' | 'anthropic', Record<ModelTier, string>> = {
  openai: {
    departments:    'gpt-5.4',
    // The server's own default. gpt-5.4-mini kept failing the decision's
    // schema, which left a turn with no decision from its leader.
    commander:      'gpt-4o',
    director:       'gpt-5.4-mini',
    judge:          'gpt-5.4-mini',
    agentReactions: 'gpt-5.4-nano',
  },
  anthropic: {
    departments:    'claude-sonnet-5-5',
    commander:      'claude-haiku-5-5',
    director:       'claude-haiku-5-5',
    judge:          'claude-haiku-5-5',
    agentReactions: 'claude-haiku-5-5',
  },
};

export const TIER_LABELS: Record<ModelTier, { label: string; help: string }> = {
  departments:    { label: 'Departments (forges)',   help: 'Writes code, schemas, test cases. Quality matters — cheap tier produces broken forges.' },
  commander:      { label: 'Commander',              help: 'Picks an option from the department reports. Needs a model that keeps to a long structured answer.' },
  director:       { label: 'Event Director',         help: 'Generates crisis events as structured JSON batches.' },
  judge:          { label: 'Judge (code review)',    help: 'Reviews forged tool code for safety + correctness.' },
  agentReactions: { label: 'Agent Reactions',        help: 'One to two sentences per colonist per turn. Highest volume — pick cheapest.' },
};
