/**
 * The providers Settings lists, as the server names them in /admin-config:
 * AgentOS's text providers, each with whether it runs on this computer and
 * the variables its key and address are read from (src/engine/provider/
 * providers.ts `providerChoices`). The page keeps no list of its own; until
 * the server has answered it knows the two providers every server has.
 *
 * @module paracosm/dashboard/settings/providers
 */
import { isTieredProvider, type TieredProvider } from './modelTiers.js';

/** A provider as the server lists it. */
export interface ListedProvider {
  id: string;
  label: string;
  /** True when it runs on the computer the server runs on: it takes an address and no key. */
  local: boolean;
  needsKey: boolean;
  keyEnv?: string;
  urlEnv?: string;
  defaultBaseUrl?: string;
  defaultModel?: string;
  /** True when the server's environment holds this provider's key. */
  keySet?: boolean;
  /** True when the server's environment names this provider's address (`urlEnv`). */
  urlSet?: boolean;
}

/** The providers of an /admin-config answer; an answer with none lists none. */
export function readListedProviders(value: unknown): ListedProvider[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is ListedProvider =>
    !!entry && typeof entry === 'object'
    && typeof (entry as ListedProvider).id === 'string'
    && typeof (entry as ListedProvider).label === 'string');
}

/** The two providers whose keys a visitor can give, in the order their rows stand. */
export const KEY_PROVIDERS: readonly TieredProvider[] = ['openai', 'anthropic'];

const KEY_PROVIDER_NAMES: Readonly<Record<TieredProvider, string>> = { openai: 'OpenAI', anthropic: 'Anthropic' };

/** A provider's name: the server's word for it, and the id of one the server has not named. */
export function providerLabel(id: string, listed: readonly ListedProvider[] = []): string {
  if (isTieredProvider(id)) return KEY_PROVIDER_NAMES[id];
  return listed.find(entry => entry.id === id)?.label ?? id;
}

/**
 * Where a person makes a key at each provider, and where that provider's own
 * spending limit is set, read at the providers' own guides on 24 December 2026:
 * OpenAI's limit is set on the key itself
 * (https://developers.openai.com/api/docs/guides/spend-limits), Anthropic's on
 * a page of its own (https://platform.claude.com/docs/en/get-api-key,
 * https://platform.claude.com/docs/en/api/rate-limits).
 */
export const KEY_PAGES: Readonly<Record<TieredProvider, { keys: string; limit: string }>> = {
  openai: { keys: 'https://platform.openai.com/api-keys', limit: 'https://platform.openai.com/api-keys' },
  anthropic: { keys: 'https://platform.claude.com/keys/api-keys', limit: 'https://platform.claude.com/spending/spend-limits' },
};
