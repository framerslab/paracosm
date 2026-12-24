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

/** The model a run's verdict is written by under a profile, or null for a profile that writes none. */
export const verdictModel = (provider: TieredProvider, profileId: DashboardEconomicsProfileId): string | null =>
  resolveVerdictModel(provider, resolveProfile(provider, profileId));

/**
 * What a cost choice means for a run, in the one line under the choices.
 * Balanced puts its strong model on the tools, and on some providers on the
 * leaders too, so its line is read from the roles it sets.
 */
export function profileLine(provider: TieredProvider, profileId: DashboardEconomicsProfileId): string {
  const { departments, commander } = tierModels(provider, profileId);
  if (profileId === 'balanced' && commander === departments) return 'A strong model leads and writes tools, cheaper ones do the rest.';
  return ECONOMICS_PROFILE_OPTIONS.find(option => option.value === profileId)!.description;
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

/** A model's prices in and out, in USD for a million tokens, as the table and the lists write them; undefined for a model with no known price. */
export function modelPrices(model: string): { input: string; output: string } | undefined {
  const rate = Object.hasOwn(MODEL_PRICING, model) ? MODEL_PRICING[model] : undefined;
  return rate && { input: `$${rate.input.toFixed(2)}`, output: `$${rate.output.toFixed(2)}` };
}

/** A model's name with its prices, as a role's list offers it: "gpt-6-luna ($0.10 in, $0.50 out)". */
export function modelLabel(model: string): string {
  const prices = modelPrices(model);
  return prices ? `${model} (${prices.input} in, ${prices.output} out)` : model;
}
