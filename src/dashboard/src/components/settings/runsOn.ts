/**
 * Whose key the next run goes out on, worked out once for Settings: the
 * status in its tab row, the row marked "In use", the sentence under API
 * keys and what is said once a key is gone all read it. It follows the rules
 * a launch is made by (runProvider), so Settings never names another payer
 * than the one the server charges.
 *
 * @module paracosm/dashboard/settings/runsOn
 */
import { LOOPBACK_HOSTNAMES, normalizeCredential } from '../../../../engine/provider/credentials.js';
import type { KeyOverrides, ModelChoice } from '../../hooks/useLastLaunchConfig.js';
import { isTieredProvider } from './modelTiers.js';
import type { ListedProvider } from './providers.js';
import { chosenProviderPart, modelAddress, runProvider, type ServerKeys } from './runChoices.js';
import { FREE_RUNS_USE_OURS, NO_FREE_RUN_LEFT, NO_KEY_NO_RUNS, onLocalModel, onServersKey, onYourKey, refusedYourKey } from './settingsWords.js';

/** What the server says of itself, and whether it has said it. */
export interface SettingsServer extends ServerKeys {
  status: 'loading' | 'ready' | 'error';
  providers?: readonly ListedProvider[];
}

/** Where a model on someone's own computer is asked: here, on another computer by its host, or where the server's own variable points, which the page is not told. */
export type ModelPlace = 'here' | 'variable' | { host: string };

/**
 * Who the next run runs on: a key saved in this tab, the demo's own key, a
 * key of the server's, a model on a computer, or nobody, when no key is set
 * for the provider chosen. `unknown` until the server has said whose keys it
 * holds.
 */
export type RunsOn =
  | { by: 'own'; provider: string }
  | { by: 'free' }
  | { by: 'server'; provider: string; needsKey: boolean }
  | { by: 'local'; provider: string; place: ModelPlace }
  | { by: 'nobody'; provider: string }
  | { by: 'unknown' };

/** Where the calls of a provider on this computer go, from the address typed for it and what the server says of its own. */
export function modelPlace(listed: ListedProvider | undefined, typed: string): ModelPlace {
  const address = modelAddress(typed);
  if (address) {
    const { hostname } = new URL(address);
    return LOOPBACK_HOSTNAMES.has(hostname) ? 'here' : { host: hostname };
  }
  return address === '' && listed?.urlSet === false ? 'here' : 'variable';
}

export function runsOn(choice: ModelChoice, overrides: KeyOverrides, server: SettingsServer): RunsOn {
  const provider = runProvider(choice, overrides, server);
  if (isTieredProvider(provider)) {
    if (normalizeCredential(overrides[provider]) !== undefined) return { by: 'own', provider };
    if (server.status !== 'ready') return { by: 'unknown' };
    if (server.hostedDemo) return { by: 'free' };
    return server.keys?.[provider] ? { by: 'server', provider, needsKey: true } : { by: 'nobody', provider };
  }
  if (server.status !== 'ready') return { by: 'unknown' };
  const listed = server.providers?.find(entry => entry.id === provider);
  if (listed?.local) return { by: 'local', provider, place: modelPlace(listed, chosenProviderPart(choice, provider).baseUrl ?? '') };
  return listed?.needsKey && !listed.keySet ? { by: 'nobody', provider } : { by: 'server', provider, needsKey: listed?.needsKey === true };
}

/** What the next runs use, in a few words: "Runs use your OpenAI key". Empty until it is known. */
export function runsUse(runs: RunsOn, { label, refused = false, noneLeft = false }: {
  /** A provider's name, by its id. */
  label: (provider: string) => string;
  /** Whether the provider refused the key in use. */
  refused?: boolean;
  /** Whether no free run is left today. */
  noneLeft?: boolean;
}): string {
  switch (runs.by) {
    case 'own': return (refused ? refusedYourKey : onYourKey)(label(runs.provider));
    case 'free': return noneLeft ? NO_FREE_RUN_LEFT : FREE_RUNS_USE_OURS;
    case 'server': return onServersKey(label(runs.provider), runs.needsKey);
    case 'local': return onLocalModel(label(runs.provider), runs.place);
    case 'nobody': return NO_KEY_NO_RUNS;
    case 'unknown': return '';
  }
}

/** Whether a provider is the one the next run goes to, with a key or a model to go with. */
export const inUse = (runs: RunsOn, provider: string): boolean =>
  (runs.by === 'own' || runs.by === 'server' || runs.by === 'local') && runs.provider === provider;

/**
 * Whether runs could go to one of the two providers with keys and do not: it
 * has a key, here or on a server of one's own, and choosing it would send
 * them there. A lone key in the tab sends every run to its own provider, so
 * the other's key on the server waits.
 */
export function canUse(provider: string, choice: ModelChoice, overrides: KeyOverrides, server: SettingsServer): boolean {
  const next = runsOn({ ...choice, provider }, overrides, server);
  return inUse(next, provider) && !inUse(runsOn(choice, overrides, server), provider);
}
