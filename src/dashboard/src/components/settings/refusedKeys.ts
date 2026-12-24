/**
 * Which of this tab's provider keys their provider refused, on a run, on the
 * leaders a run writes, on a compile or on a chat. Settings says so in the
 * key's own row, and the key stays there to be replaced.
 *
 * What is kept is a fingerprint of the refused key beside its provider's
 * name, in this tab's session storage (or in the page where the browser
 * refuses it), so the mark holds across the page load a link into Settings
 * makes and ends by itself once the tab holds another key.
 *
 * @module paracosm/dashboard/settings/refusedKeys
 */
import { credentialFingerprint, normalizeCredential } from '../../../../engine/provider/credentials.js';
import { readTabKeyOverrides } from '../../hooks/useLastLaunchConfig.js';
import { isTieredProvider, type TieredProvider } from './modelTiers.js';
import type { SavedProviderKeys } from './sessionProviderKeys.js';

/** sessionStorage key holding the fingerprint of each provider's refused key. */
export const REFUSED_KEYS_KEY = 'paracosm:refusedKeys';

/** The window event sent once a key is marked refused, to the readers in this page. */
export const REFUSED_KEYS_CHANGED = 'paracosm:refused-keys-changed';

type Refused = Partial<Record<TieredProvider, string>>;

/** What the page holds where the browser refuses storage. */
let heldByPage: Refused | null = null;

function readRefused(): Refused {
  if (heldByPage) return heldByPage;
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(REFUSED_KEYS_KEY) ?? 'null') as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Refused : {};
  } catch {
    return {};
  }
}

/**
 * Notes that a provider refused the key this tab holds for it. With no
 * provider named, or one whose keys have no row here, it is the one key the
 * tab holds, and nothing is noted where it holds both or neither.
 */
export function markKeyRefused(provider?: string): void {
  const keys = readTabKeyOverrides();
  const held = (['openai', 'anthropic'] as const).filter(id => normalizeCredential(keys[id]) !== undefined);
  const refused = provider !== undefined && isTieredProvider(provider) ? provider : held.length === 1 ? held[0] : undefined;
  if (refused === undefined || !held.includes(refused)) return;
  const next: Refused = { ...readRefused(), [refused]: credentialFingerprint(keys[refused]) };
  try {
    window.sessionStorage.setItem(REFUSED_KEYS_KEY, JSON.stringify(next));
    heldByPage = null;
  } catch {
    heldByPage = next;
  }
  window.dispatchEvent(new Event(REFUSED_KEYS_CHANGED));
}

/** Whether a provider refused the very key these overrides hold for it. */
export function isKeyRefused(provider: string, overrides: SavedProviderKeys): boolean {
  if (!isTieredProvider(provider) || normalizeCredential(overrides[provider]) === undefined) return false;
  return readRefused()[provider] === credentialFingerprint(overrides[provider]);
}
