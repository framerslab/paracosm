/**
 * What a run takes from the choices made in Settings: the provider it goes
 * to, the roles put on a model by hand and whether it can search the web.
 * Settings shows its controls from here and a launch is worked out from here
 * (chosenRunFields in effectiveLaunch.ts), by the rules the server reads a
 * request by, so what Settings shows is what a run gets.
 *
 * @module paracosm/dashboard/settings/runChoices
 */
import { normalizeCredential, resolveProviderFromCredentials } from '../../../../engine/provider/credentials.js';
import type { KeyOverrides, ModelChoice, ProviderChoice } from '../../hooks/useLastLaunchConfig.js';
import { hasSessionProviderKey, sessionProviderKeys, type SavedProviderKeys } from './sessionProviderKeys.js';
import { isTieredProvider, MODEL_TIERS, OFFERED_MODELS, profileSearches, tierModels, type ModelTier, type TieredProvider, type TierModels } from './modelTiers.js';
import type { DashboardEconomicsProfileId } from './economicsProfiles.js';

/**
 * What the server says of itself (GET /admin-config): whether it is the
 * hosted demo, and which keys its environment holds. Neither is there until
 * it has answered.
 */
export interface ServerKeys {
  hostedDemo?: boolean;
  keys?: Partial<Record<keyof KeyOverrides | 'brave', boolean>>;
}

/** The cost profile a run takes where none was chosen: the server's own default. */
export const DEFAULT_PROFILE: DashboardEconomicsProfileId = 'balanced';

/** Whether a run goes out on the host's keys: on the hosted demo, with no provider key in this tab. */
export const onHostKeys = (overrides: SavedProviderKeys, server: ServerKeys): boolean =>
  server.hostedDemo === true && !hasSessionProviderKey(overrides);

/**
 * The provider a run goes to. One other than OpenAI and Anthropic is kept as
 * chosen. Of those two, a key saved in this tab for one alone decides; with
 * both, or neither, the one chosen does, OpenAI until one is. On a server of
 * one's own with no key in this tab, a provider that server holds no key for
 * gives way to the other when it holds that one's.
 */
export function runProvider(choice: ModelChoice, overrides: SavedProviderKeys, server: ServerKeys = {}): string {
  const asked: string = resolveProviderFromCredentials(choice.provider, sessionProviderKeys(overrides), 'openai');
  if (!isTieredProvider(asked) || hasSessionProviderKey(overrides) || server.hostedDemo) return asked;
  const other: TieredProvider = asked === 'openai' ? 'anthropic' : 'openai';
  return server.keys?.[asked] === false && server.keys[other] ? other : asked;
}

/** The roles put on a model by hand for a provider, the ones it offers apart from the ones it does not, which a run leaves out. */
export function handPicked(choice: ModelChoice, provider: TieredProvider): { changed: TierModels; notOffered: TierModels } {
  const roles: TierModels = chosenProviderPart(choice, provider).roles ?? {};
  const changed: TierModels = {};
  const notOffered: TierModels = {};
  for (const tier of MODEL_TIERS) {
    const model = roles[tier];
    if (model) (OFFERED_MODELS[provider].includes(model) ? changed : notOffered)[tier] = model;
  }
  return { changed, notOffered };
}

/** What was chosen for one provider; empty for nothing. */
export const chosenProviderPart = (choice: ModelChoice, provider: string): ProviderChoice => choice.byProvider?.[provider] ?? {};

/** The choice with one provider's part replaced; every other provider keeps its own. */
export const withProviderChoice = (choice: ModelChoice, provider: string, own: ProviderChoice): ModelChoice =>
  ({ ...choice, byProvider: { ...choice.byProvider, [provider]: own } });

/**
 * The choice with a role put on `model` by hand, or back on the profile's own
 * with none. The model a role runs on unnamed is no change, so choosing it
 * puts the role back; unnamed, the event director runs on a commander's model
 * put there by hand, as the server resolves it.
 */
export function withRole(choice: ModelChoice, provider: TieredProvider, tier: ModelTier, model?: string): ModelChoice {
  const { [tier]: _was, ...others } = handPicked(choice, provider).changed;
  const unnamed = tierModels(provider, choice.profileId ?? DEFAULT_PROFILE, others)[tier];
  return withProviderChoice(choice, provider, { roles: model === undefined || model === unnamed ? others : { ...others, [tier]: model } });
}

/** Why a run cannot search the web: it is a free run, its profile never searches, or there is no search key it can use. */
export type SearchHeld = 'free' | 'profile' | 'key';

/**
 * What keeps a run from searching the web, or null when it can. A server's own
 * search keys count on a server of one's own alone. Until the server has said
 * which it holds, a missing key holds nothing back: the choice stands, and a run
 * with nothing to search with uses the scenario's own sources.
 */
export function searchHeldBy(choice: ModelChoice, overrides: KeyOverrides, server: ServerKeys = {}): SearchHeld | null {
  if (onHostKeys(overrides, server)) return 'free';
  if (!profileSearches(choice.profileId ?? DEFAULT_PROFILE)) return 'profile';
  if ([overrides.serper, overrides.tavily, overrides.firecrawl].some(key => normalizeCredential(key) !== undefined)) return null;
  if (server.hostedDemo) return 'key';
  const { keys } = server;
  return !keys || keys.serper || keys.tavily || keys.firecrawl || keys.brave ? null : 'key';
}

/** The address typed for a model on this computer, written out in full: `localhost:11434` is http://localhost:11434. Null for what is no address. */
export function modelAddress(text: string): string | null {
  const typed = text.trim();
  if (!typed) return '';
  // A browser takes a space inside a host name and writes it out as %20.
  if (/\s/.test(typed)) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(typed)?.[1];
  if (scheme && !/^https?$/i.test(scheme)) return null;
  const address = scheme ? typed : `http://${typed}`;
  try {
    return new URL(address).hostname ? address : null;
  } catch {
    return null;
  }
}
