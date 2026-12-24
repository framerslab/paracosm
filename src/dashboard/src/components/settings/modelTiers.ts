/**
 * The models Settings shows for a run's roles, none of them a table of the
 * page's own. A role's model is the one the server resolves for the same
 * request (DEFAULT_MODELS under resolveEconomicsProfile), the models on offer
 * are the ones the cost profiles use, and each price is the one a run is billed
 * at (MODEL_PRICING). tests/dashboard/settings-model-tiers.test.ts compares
 * them with what the server makes of a launch.
 *
 * @module paracosm/dashboard/settings/modelTiers
 */
import { DEFAULT_MODELS } from '../../../../runtime/economics/default-models.js';
import { resolveEconomicsProfile, resolveVerdictModel } from '../../../../runtime/economics/economics-profile.js';
import { MODEL_PRICING } from '../../../../runtime/economics/pricing.js';
import { ECONOMICS_PROFILE_OPTIONS, type DashboardEconomicsProfileId } from './economicsProfiles.js';

/** The providers whose roles take a model each: the two whose keys have fields in Settings. Any other runs every role on one. */
export type TieredProvider = 'openai' | 'anthropic';

/** True for the two providers whose roles take a model each, OpenAI and Anthropic. */
export const isTieredProvider = (provider: string): provider is TieredProvider => provider === 'openai' || provider === 'anthropic';

/** The five roles of a run whose model a person can choose, by the key a launch posts. */
export const MODEL_TIERS = ['departments', 'commander', 'director', 'judge', 'agentReactions'] as const;
export type ModelTier = (typeof MODEL_TIERS)[number];

/** A model for some of the roles. */
export type TierModels = Partial<Record<ModelTier, string>>;

const resolveProfile = (provider: TieredProvider, profileId: DashboardEconomicsProfileId, named: TierModels = {}) =>
  resolveEconomicsProfile({ profileId, provider, baseModels: DEFAULT_MODELS[provider]!, overrides: named });

/** The model each role runs on under a profile, with the roles `named` puts on another: what the server resolves for the same launch. */
export function tierModels(provider: TieredProvider, profileId: DashboardEconomicsProfileId, named?: TierModels): Record<ModelTier, string> {
  return resolveProfile(provider, profileId, named).models as Record<ModelTier, string>;
}

/** Whether departments may search the web under a profile, when a run asks them to. */
export const profileSearches = (profileId: DashboardEconomicsProfileId): boolean =>
  resolveProfile('openai', profileId).search.mode !== 'off';

/** Every model the profiles use on a provider, for a role or for the verdict, cheapest first. */
function modelsOfferedBy(provider: TieredProvider): readonly string[] {
  const used = ECONOMICS_PROFILE_OPTIONS.flatMap(({ value }) => {
    const economics = resolveProfile(provider, value);
    return [...Object.values(economics.models), resolveVerdictModel(provider, economics)];
  });
  const price = (model: string) => MODEL_PRICING[model] ?? { input: Number.MAX_VALUE, output: Number.MAX_VALUE };
  return [...new Set(used.filter((model): model is string => typeof model === 'string'))]
    .sort((a, b) => price(a).input - price(b).input || price(a).output - price(b).output);
}

/** The models a role can be put on by hand, by provider. */
export const OFFERED_MODELS: Readonly<Record<TieredProvider, readonly string[]>> = {
  openai: modelsOfferedBy('openai'),
  anthropic: modelsOfferedBy('anthropic'),
};

const usd = (price: number): string => `$${Number.isInteger(price) ? price : price.toFixed(2)}`;

/** A model's name with its prices in and out, in USD for a million tokens: "gpt-6-luna ($0.10 / $0.50)". */
export function modelLabel(model: string): string {
  const rate = MODEL_PRICING[model];
  return rate ? `${model} (${usd(rate.input)} / ${usd(rate.output)})` : model;
}

/** Each role's name in Settings and the line of help under its select. */
export const TIER_LABELS: Record<ModelTier, { label: string; help: string }> = {
  departments:    { label: 'Departments (forges)',   help: 'Writes code, schemas, test cases. Quality matters — cheap tier produces broken forges.' },
  commander:      { label: 'Commander',              help: 'Picks an option from the department reports. Needs a model that keeps to a long structured answer.' },
  director:       { label: 'Event Director',         help: 'Generates crisis events as structured JSON batches.' },
  judge:          { label: 'Judge (code review)',    help: 'Reviews forged tool code for safety + correctness.' },
  agentReactions: { label: 'Agent Reactions',        help: 'One to two sentences per colonist per turn. Highest volume — pick cheapest.' },
};
